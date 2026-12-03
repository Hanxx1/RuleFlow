import sqlite3

import pytest

from app.auth import conn
from app.parsing import parse_bytes
from app.services.course_materials import CourseMaterialError, CourseMaterials, initialize_repository
from app.services.documents import document_root, store_document
from app.services.knowledge import index_document
from helpers import account, client, head


@pytest.fixture
def materials():
    user = account('cm004-owner@example.com')
    other = account('cm004-other@example.com')
    db = conn()
    initialize_repository(db)
    owner = db.execute('SELECT id FROM users WHERE email=?', ('cm004-owner@example.com',)).fetchone()['id']
    other_owner = db.execute('SELECT id FROM users WHERE email=?', ('cm004-other@example.com',)).fetchone()['id']
    originals = {}
    indexed = {}

    def probe(owner_id, document_id, _sha256):
        return originals.get((owner_id, document_id), 'valid')

    def index_version(owner_id, document_id):
        return indexed.get((owner_id, document_id))

    def index_saved(connection, owner_id, document_id):
        index_document(connection, owner_id, document_id, 'Saved source')
        document = connection.execute('SELECT revision,sha256 FROM documents WHERE id=? AND owner_id=?',
                                      (document_id, owner_id)).fetchone()
        indexed[(owner_id, document_id)] = (document['revision'], document['sha256'])

    service = CourseMaterials(db, owner, probe, index_version, index_saved)
    outsider = CourseMaterials(db, other_owner, probe, index_version, index_saved)
    return db, user, other, service, outsider, originals, indexed


def imported(db, user, text, indexed):
    response = client.post('/api/v1/knowledge/text', headers=head(user),
                           json={'title': 'Shared fixture', 'text': text, 'consent': True})
    assert response.status_code == 200, response.text
    document_id = response.json()['data']['document_id']
    document = db.execute('SELECT owner_id,revision,sha256 FROM documents WHERE id=?', (document_id,)).fetchone()
    indexed[(document['owner_id'], document_id)] = (document['revision'], document['sha256'])
    return document_id, document['revision'], document['sha256']


def test_two_terms_shared_material_unlink_and_scoped_search(materials):
    db, user, other, service, outsider, originals, indexed = materials
    doc, revision, digest = imported(db, user, 'calculus final report policy', indexed)
    foreign, _, _ = imported(db, other, 'calculus private report policy', indexed)
    for course in ('spring-software', 'autumn-software'):
        assert service.register(course)['scope_revision'] == 0
        service.link(course, doc, revision, digest, 0, 'link-' + course)
    service.register('empty-course')
    assert service.search('empty-course', 'calculus')['items'] == []
    assert [item['reference']['document_id'] for item in service.search('spring-software', 'calculus')['items']] == [doc]
    with pytest.raises(CourseMaterialError, match='COURSE_SCOPE_UNAVAILABLE'):
        outsider.list_course('spring-software')
    with pytest.raises(CourseMaterialError, match='COURSE_SCOPE_UNAVAILABLE'):
        outsider.search('spring-software', 'calculus')
    with pytest.raises(CourseMaterialError, match='MATERIAL_UNAVAILABLE'):
        service.link('spring-software', foreign, revision, digest, 1, 'foreign-link')
    service.unlink('spring-software', doc, 1, 'unlink-spring')
    assert service.list_course('spring-software') == []
    assert service.list_course('autumn-software') == [{'document_id': doc, 'status': 'valid'}]
    assert [item['reference']['document_id'] for item in service.search('autumn-software', 'calculus')['items']] == [doc]
    assert db.execute('SELECT 1 FROM documents WHERE id=?', (doc,)).fetchone() is not None


def test_states_stale_and_restore_only_deleted_links(materials):
    db, user, _, service, _, originals, indexed = materials
    doc, revision, digest = imported(db, user, 'shared original policy', indexed)
    course = 'spring-software'
    service.register(course)
    service.link(course, doc, revision, digest, 0, 'link')
    with pytest.raises(CourseMaterialError, match='COURSE_SCOPE_STALE'):
        service.deactivate(course, 0, 'delete')
    deleted = service.deactivate(course, 1, 'delete')
    assert deleted['scope_revision'] == 2 and len(deleted['changed_links']) == 1
    assert service.receipt('delete') == deleted
    assert service.deactivate(course, 1, 'delete') == deleted
    with pytest.raises(CourseMaterialError, match='OPERATION_KEY_CONFLICT'):
        service.deactivate(course, 2, 'delete')
    assert not service.scope(course)['active']
    with pytest.raises(CourseMaterialError, match='COURSE_SCOPE_INACTIVE'):
        service.link(course, doc, revision, digest, 2, 'relink')
    originals[(service.owner_id, doc)] = 'offline'
    restored = service.restore(course, 'delete', 2, 'restore')
    assert restored['changed_document_ids'] == []
    assert restored['pending'] == [{'document_id': doc, 'status': 'pending_offline'}]
    assert service.receipt('restore') == restored
    assert service.list_course(course) == []


def test_restore_rechecks_only_original_delete_changes(materials):
    db, user, _, service, _, originals, indexed = materials
    first, revision, digest = imported(db, user, 'original course material', indexed)
    second, revision_two, digest_two = imported(db, user, 'other course material', indexed)
    service.register('course-a')
    service.register('course-b')
    service.link('course-a', first, revision, digest, 0, 'link-a')
    service.link('course-b', second, revision_two, digest_two, 0, 'link-b')
    deleted = service.deactivate('course-a', 1, 'delete-a')
    assert [item['document_id'] for item in deleted['changed_links']] == [first]
    restored = service.restore('course-a', 'delete-a', 2, 'restore-a')
    assert restored['changed_document_ids'] == [first]
    assert service.list_course('course-a') == [{'document_id': first, 'status': 'valid'}]
    assert service.list_course('course-b') == [{'document_id': second, 'status': 'valid'}]
    assert service.restore('course-a', 'delete-a', 2, 'restore-a') == restored


def test_reference_statuses_and_unknown_index_version(materials):
    db, user, _, service, _, originals, indexed = materials
    doc, revision, digest = imported(db, user, 'document status fixture', indexed)
    assert service.verify(doc, revision, digest) == 'valid'
    originals[(service.owner_id, doc)] = 'missing'
    assert service.verify(doc, revision, digest) == 'original_missing'
    originals[(service.owner_id, doc)] = 'valid'
    indexed.pop((service.owner_id, doc))
    assert service.verify(doc, revision, digest) == 'index_version_unknown'
    indexed[(service.owner_id, doc)] = (revision, digest)
    db.execute('DELETE FROM knowledge_chunks WHERE knowledge_id IN (SELECT id FROM knowledge_documents WHERE document_id=?)', (doc,))
    db.execute('DELETE FROM knowledge_documents WHERE document_id=?', (doc,))
    db.commit()
    assert service.verify(doc, revision, digest) == 'index_missing'
    db.execute('UPDATE documents SET revision=revision+1 WHERE id=?', (doc,))
    db.commit()
    assert service.verify(doc, revision, digest) == 'document_changed'
    assert service.verify('foreign-id', revision, digest) == 'unauthorized'


def test_import_modes_idempotency_and_transaction_rollback(materials):
    db, user, _, service, _, originals, indexed = materials
    doc, revision, digest = imported(db, user, 'indexed course source', indexed)
    service.register('course-a')
    outcome = service.execute_import(candidate_id='candidate-1', candidate_revision=4,
        course_id='course-a', document_id=doc, document_revision=revision,
        document_sha256=digest, expected_revision=0, operation_key='import-1', mode='existing')
    assert outcome['status'] == 'success'
    assert service.execute_import(candidate_id='candidate-1', candidate_revision=4,
        course_id='course-a', document_id=doc, document_revision=revision,
        document_sha256=digest, expected_revision=0, operation_key='import-1', mode='existing') == outcome
    with pytest.raises(CourseMaterialError, match='OPERATION_KEY_CONFLICT'):
        service.execute_import(candidate_id='candidate-1', candidate_revision=5,
            course_id='course-a', document_id=doc, document_revision=revision,
            document_sha256=digest, expected_revision=0, operation_key='import-1', mode='existing')
    assert service.query_operation('lost-response') == {'status': 'unknown'}
    assert service.query_operation('import-1') == outcome

    service.register('course-b')
    with db:
        saved = store_document(db, document_root(), service.owner_id,
                               b'saved RF-013 document', 'text/plain', 'saved.txt', parse_bytes)
    saved_id = saved['id']
    saved = db.execute('SELECT revision,sha256 FROM documents WHERE id=?', (saved_id,)).fetchone()
    complete = service.execute_import(candidate_id='candidate-2', candidate_revision=4,
        course_id='course-b', document_id=saved_id, document_revision=saved['revision'],
        document_sha256=saved['sha256'], expected_revision=0, operation_key='import-2', mode='index_saved')
    assert complete['changed_document_ids'] == [saved_id]
    assert service.list_course('course-b') == [{'document_id': saved_id, 'status': 'valid'}]

    service.register('course-c')
    db.execute("""CREATE TEMP TRIGGER fail_receipt BEFORE INSERT ON cm_material_receipts
        BEGIN SELECT RAISE(ABORT, 'receipt failure'); END""")
    with pytest.raises(sqlite3.IntegrityError, match='receipt failure'):
        service.link('course-c', doc, revision, digest, 0, 'failed')
    db.execute('DROP TRIGGER fail_receipt')
    assert service.list_course('course-c') == []
    assert service.scope('course-c')['scope_revision'] == 0
    assert service.receipt('failed') is None


def test_old_deactivation_cannot_restore_a_later_cycle(materials):
    db, user, _, service, _, _, indexed = materials
    doc, revision, digest = imported(db, user, 'calculus original', indexed)
    service.register('course')
    service.link('course', doc, revision, digest, 0, 'link')
    first = service.deactivate('course', 1, 'delete-first')
    restored = service.restore('course', 'delete-first', 2, 'restore-first')
    service.unlink('course', doc, 3, 'intentional-unlink')
    second = service.deactivate('course', 4, 'delete-second')
    before = list(db.iterdump())
    with pytest.raises(CourseMaterialError, match='DELETE_RECEIPT_UNAVAILABLE'):
        service.restore('course', 'delete-first', 5, 'restore-stale')
    assert list(db.iterdump()) == before
    assert service.receipt('restore-stale') is None
    # Successful keys replay their original receipt, even across later cycles.
    assert service.restore('course', 'delete-first', 2, 'restore-first') == restored
    assert service.deactivate('course', 1, 'delete-first') == first
    assert service.scope('course') == {'course_id': 'course', 'scope_revision': 5, 'active': False}
    assert second['changed_links'] == []
    current = service.restore('course', 'delete-second', 5, 'restore-second')
    assert current['changed_document_ids'] == []
    assert service.list_course('course') == []


@pytest.mark.parametrize('change', ['revision', 'unlink', 'deactivate'])
def test_search_uses_one_snapshot_across_concurrent_commit(materials, tmp_path, monkeypatch, change):
    from contextlib import closing
    from app.services import course_materials as module
    db, user, _, original, _, _, indexed = materials
    doc, revision, digest = imported(db, user, 'calculus original authorized body', indexed)
    original.register('course')
    original.link('course', doc, revision, digest, 0, 'link')
    path = tmp_path / 'snapshot.sqlite'
    with closing(sqlite3.connect(path)) as seed:
        db.backup(seed)
        assert seed.execute('PRAGMA journal_mode=WAL').fetchone()[0] == 'wal'
    with closing(sqlite3.connect(path)) as reader, closing(sqlite3.connect(path)) as writer:
        reader.row_factory = sqlite3.Row
        service = CourseMaterials(reader, original.owner_id, original.original_probe, original.index_version)
        real_search = module.search_knowledge
        changed = False

        def concurrent_search(*args, **kwargs):
            nonlocal changed
            if not changed:
                changed = True
                with writer:
                    if change == 'revision':
                        writer.execute('UPDATE documents SET revision=revision+1 WHERE id=?', (doc,))
                    else:
                        writer.execute('DELETE FROM cm_material_links WHERE document_id=?', (doc,))
                        writer.execute('UPDATE cm_course_scopes SET revision=revision+1,active=?',
                                       (0 if change == 'deactivate' else 1,))
                    writer.execute("UPDATE knowledge_chunks SET text='calculus NEW UNAUTHORIZED BODY'")
            return real_search(*args, **kwargs)

        monkeypatch.setattr(module, 'search_knowledge', concurrent_search)
        result = service.search('course', 'calculus')
        assert result['items']
        assert all(item['quote'] == 'calculus original authorized body' for item in result['items'])
        assert 'NEW UNAUTHORIZED' not in str(result)
        assert not reader.in_transaction
        if change == 'deactivate':
            with pytest.raises(CourseMaterialError, match='COURSE_SCOPE_INACTIVE'):
                service.search('course', 'calculus')
        else:
            assert service.search('course', 'calculus')['items'] == []
        assert not reader.in_transaction


def test_read_failure_preserves_outer_transaction(materials, monkeypatch):
    from app.services import course_materials as module
    db, _, _, service, *_ = materials
    service.register('course')
    db.execute('BEGIN')
    db.execute("UPDATE cm_course_scopes SET revision=7 WHERE course_id='course'")
    def failed(*args, **kwargs):
        raise RuntimeError('synthetic read failure')
    monkeypatch.setattr(module, 'search_knowledge', failed)
    with pytest.raises(RuntimeError, match='synthetic read failure'):
        service.search('course', 'query')
    assert db.in_transaction
    assert service.scope('course')['scope_revision'] == 7
    db.rollback()
    assert service.scope('course')['scope_revision'] == 0
