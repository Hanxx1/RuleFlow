"""Explicit B/C experiment: pytest server/tests/cm004_composition_checks.py.

Not default-collected: the reviewed B commit must exist in the local Git object
database. No fetch, production wiring or migrations occur during these checks.
The subclass below is a proposed test-only seam, not B's shipped implementation.
"""
import hashlib
import importlib.util
from pathlib import Path
import sqlite3
import subprocess

import pytest

from app.auth import conn
from app.services.course_material_verification import inspect_course_material_version
from app.services.documents import content_path
from app.services.knowledge_index_verification import (
    ALGORITHM_VERSION, IndexMetadata, verify_knowledge_index,
)
from helpers import account, client, head


B_COMMIT = 'b770bc5a9b43318147972c3c2abf273b1519b9f8'


@pytest.fixture
def b_modules(tmp_path, monkeypatch):
    """Import exact reviewed Git blobs privately, without replacing app modules."""
    root = Path(__file__).resolve().parents[2]
    modules = []
    for name in ('knowledge', 'course_materials'):
        result = subprocess.run(
            ['git', 'show', f'{B_COMMIT}:server/app/services/{name}.py'],
            cwd=root, capture_output=True, check=True, timeout=15)
        path = tmp_path / f'b_{name}.py'
        path.write_bytes(result.stdout)
        spec = importlib.util.spec_from_file_location(f'app.services._cm004_b_{name}', path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        modules.append(module)
    knowledge, materials = modules
    # Equivalent to B's original relative import on B's own branch. This does
    # not replace main's knowledge.search or install B code in the source tree.
    monkeypatch.setattr(materials, 'search_knowledge', knowledge.search)
    return knowledge, materials


@pytest.fixture
def composition(b_modules, tmp_path, monkeypatch):
    monkeypatch.setenv('DOCUMENT_UPLOAD_ROOT', str(tmp_path / 'originals'))
    user = account('cm004-composition@example.com')
    other = account('cm004-composition-other@example.com')
    db = conn()
    b_modules[1].initialize_repository(db)  # draft tables only in isolated test DB
    metadata = {}

    def imported(current_user=None, text='calculus report requirements', title='Synthetic course material'):
        current_user = current_user or user
        response = client.post('/api/v1/knowledge/text', headers=head(current_user), json={
            'title': title, 'text': text, 'consent': True})
        assert response.status_code == 200, response.text
        saved = response.json()['data']
        document = db.execute('SELECT * FROM documents WHERE id=?', (saved['document_id'],)).fetchone()
        # This fixture witnesses a new build; never infer legacy production history.
        metadata[(document['owner_id'], saved['id'])] = IndexMetadata(
            document['owner_id'], saved['id'], document['revision'], document['sha256'],
            ALGORITHM_VERSION, '2026-12-02T00:00:00+00:00')
        return dict(document)

    document = imported(user)
    owner = document['owner_id']
    root = tmp_path / 'originals'

    def read_metadata(connection, owner_id, knowledge_id):
        assert connection is db
        return metadata.get((owner_id, knowledge_id))

    def forbidden(*args):
        pytest.fail('proposed complete verifier must not use lossy legacy callbacks')

    class ProposedVerifiedMaterials(b_modules[1].CourseMaterials):
        def verify(self, document_id, revision, sha256):
            return inspect_course_material_version(
                self.db, owner_id=self.owner_id, document_id=document_id,
                expected_revision=revision, expected_sha256=sha256,
                original_root=root, read_metadata=read_metadata).status

    service = ProposedVerifiedMaterials(db, owner, forbidden, forbidden)
    return db, service, document, imported, other, metadata, root, read_metadata, b_modules


def linked(composition, course='spring', key='link'):
    _, service, document, *_ = composition
    service.register(course)
    return service.link(course, document['id'], document['revision'], document['sha256'], 0, key)


def test_proposed_composition_lists_and_searches_actual_import_with_real_lines(composition):
    db, service, document, *_ = composition
    linked(composition)
    before = list(db.iterdump())
    assert service.list_course('spring') == [{'document_id': document['id'], 'status': 'valid'}]
    hits = service.search('spring', 'calculus report')['items']
    assert hits and {hit['reference']['document_id'] for hit in hits} == {document['id']}
    for hit in hits:
        assert hit['quote'] in 'calculus report requirements'
        for line_id in hit['reference']['line_ids']:
            assert db.execute('SELECT document_id FROM document_lines WHERE id=?', (line_id,)).fetchone()[0] == document['id']
    assert list(db.iterdump()) == before and not db.in_transaction


def test_scoped_search_excludes_same_owner_unlinked_and_foreign_documents(composition):
    db, service, document, imported, other, *_ = composition
    unlinked = imported(text='calculus report requirements private notes', title='UNLINKED PRIVATE')
    foreign = imported(other, 'calculus report requirements', 'FOREIGN PRIVATE')
    linked(composition)
    hits = service.search('spring', 'calculus', top_k=1)['items']
    assert len(hits) == 1 and hits[0]['reference']['document_id'] == document['id']
    assert unlinked['id'] not in str(hits) and foreign['id'] not in str(hits)


def test_empty_course_does_not_fall_back_to_owner_library(composition):
    _, service, *_ = composition
    service.register('empty')
    result = service.search('empty', 'calculus')
    assert result == {'status': 'available', 'items': [], 'reason': 'RAG_NO_EVIDENCE'}


def test_scope_filter_runs_before_capacity_limit_and_scoring(composition):
    db, service, document, imported, _, _, _, _, modules = composition
    unlinked = imported(text='calculus unrelated private corpus')
    chunk = db.execute('SELECT * FROM knowledge_chunks WHERE knowledge_id IN '
                       '(SELECT id FROM knowledge_documents WHERE document_id=?)', (unlinked['id'],)).fetchone()
    # An out-of-course corpus larger than search's 5000-row ceiling must not
    # hide the one authorized document or affect its retrieval capacity.
    db.executemany('INSERT INTO knowledge_chunks VALUES(?,?,?,?,?,?,?,?)', [
        (f'outside-{index}', service.owner_id, chunk['knowledge_id'], index + 1,
         chunk['text'], chunk['line_ids_json'], chunk['page'], chunk['index_version'])
        for index in range(5001)])
    db.commit()
    linked(composition)
    before = list(db.iterdump())
    assert modules[0].search(db, service.owner_id, 'calculus')['reason'] == 'knowledge_search_capacity_exceeded'
    scoped = service.search('spring', 'calculus')
    assert scoped['status'] == 'available' and scoped['items']
    assert {item['reference']['document_id'] for item in scoped['items']} == {document['id']}
    assert list(db.iterdump()) == before


def test_no_match_is_not_an_answer(composition):
    _, service, *_, modules = composition
    linked(composition)
    result = service.search('spring', 'unrelated astronomy')
    assert result['items'] == []
    answer = modules[0].answer_with_sources(result)
    assert not answer['has_enough_evidence'] and answer['claims'] == []


@pytest.mark.parametrize('change,status', [
    ('bytes', 'document_changed'), ('missing', 'original_missing'),
    ('chunks_missing', 'index_missing'), ('chunks_changed', 'index_version_unknown'),
    ('metadata_missing', 'index_version_unknown'), ('revision', 'document_changed'),
    ('parsed', 'pending_verification'),
])
def test_proposed_composition_blocks_invalid_index_from_actual_search(composition, change, status):
    db, service, document, _, _, metadata, root, _, _ = composition
    linked(composition)
    if change == 'bytes':
        content_path(root, service.owner_id, document['id']).write_bytes(b'changed bytes')
    elif change == 'missing':
        content_path(root, service.owner_id, document['id']).unlink()
    elif change == 'chunks_missing':
        db.execute('DELETE FROM knowledge_chunks')
    elif change == 'chunks_changed':
        db.execute("UPDATE knowledge_chunks SET text='modified content'")
    elif change == 'metadata_missing':
        metadata.clear()
    elif change == 'revision':
        db.execute('UPDATE documents SET revision=revision+1 WHERE id=?', (document['id'],))
    else:
        db.execute("UPDATE documents SET status='failed' WHERE id=?", (document['id'],))
    db.commit()
    before = list(db.iterdump())
    assert service.list_course('spring') == [{'document_id': document['id'], 'status': status}]
    assert service.search('spring', 'calculus')['items'] == []
    assert list(db.iterdump()) == before


def test_two_terms_shared_original_unlink_keeps_other_course_and_original(composition):
    db, service, document, _, _, _, root, *_ = composition
    linked(composition, 'spring', 'spring-link')
    linked(composition, 'autumn', 'autumn-link')
    path = content_path(root, service.owner_id, document['id'])
    before = path.read_bytes()
    outcome = service.unlink('spring', document['id'], 1, 'unlink-spring')
    assert service.unlink('spring', document['id'], 1, 'unlink-spring') == outcome
    assert service.list_course('spring') == []
    assert service.list_course('autumn')[0]['status'] == 'valid'
    assert service.search('autumn', 'calculus')['items']
    assert path.read_bytes() == before


def test_foreign_scope_is_not_readable_and_foreign_document_cannot_link(composition):
    db, service, _, imported, other, *_, modules = composition
    linked(composition)
    foreign = imported(other)
    outsider = modules[1].CourseMaterials(db, foreign['owner_id'], lambda *a: 'valid', lambda *a: None)
    before = list(db.iterdump())
    with pytest.raises(modules[1].CourseMaterialError, match='COURSE_SCOPE_UNAVAILABLE'):
        outsider.search('spring', 'calculus')
    with pytest.raises(modules[1].CourseMaterialError, match='MATERIAL_UNAVAILABLE'):
        service.link('spring', foreign['id'], foreign['revision'], foreign['sha256'], 1, 'foreign-link')
    assert list(db.iterdump()) == before


def test_link_replay_and_stale_scope_do_not_add_links_or_receipts(composition):
    db, service, document, *_, modules = composition
    outcome = linked(composition)
    before = list(db.iterdump())
    assert service.link('spring', document['id'], document['revision'], document['sha256'], 0, 'link') == outcome
    with pytest.raises(modules[1].CourseMaterialError, match='COURSE_SCOPE_STALE'):
        service.link('spring', document['id'], document['revision'], document['sha256'], 0, 'new-stale-key')
    with pytest.raises(modules[1].CourseMaterialError, match='OPERATION_KEY_CONFLICT'):
        service.link('spring', document['id'], document['revision'], document['sha256'], 1, 'link')
    assert list(db.iterdump()) == before


def test_receipt_failure_rolls_back_composed_link_without_touching_original(composition):
    db, service, document, _, _, _, root, *_ = composition
    service.register('spring')
    path = content_path(root, service.owner_id, document['id'])
    original = path.read_bytes()
    before = list(db.iterdump())
    db.execute("CREATE TEMP TRIGGER cm004_fail_receipt BEFORE INSERT ON cm_material_receipts "
               "BEGIN SELECT RAISE(ABORT, 'synthetic receipt failure'); END")
    try:
        with pytest.raises(sqlite3.IntegrityError, match='synthetic receipt failure'):
            service.link('spring', document['id'], document['revision'], document['sha256'], 0, 'failed')
        assert list(db.iterdump()) == before
        assert path.read_bytes() == original and not db.in_transaction
    finally:
        db.execute('DROP TRIGGER cm004_fail_receipt')
    assert service.link('spring', document['id'], document['revision'], document['sha256'], 0, 'failed')['status'] == 'success'


@pytest.mark.parametrize('failure,old_status,new_status', [
    ('bytes', 'pending_verification', 'document_changed'),
    ('chunks_missing', 'index_version_unknown', 'index_missing'),
])
def test_diagnostic_existing_two_callbacks_lose_reason(composition, failure, old_status, new_status):
    """Assert observed legacy behavior, not product acceptance of that behavior."""
    db, proposed, document, _, _, _, root, read_metadata, modules = composition
    def probe(owner, document_id, expected_hash):
        try:
            raw = content_path(root, owner, document_id).read_bytes()
        except OSError:
            return 'missing'
        return 'valid' if hashlib.sha256(raw).hexdigest() == expected_hash else 'changed'
    def version(owner, document_id):
        return verify_knowledge_index(db, owner_id=owner, document_id=document_id,
            original_root=root, read_metadata=read_metadata).version
    existing = modules[1].CourseMaterials(db, proposed.owner_id, probe, version)
    if failure == 'bytes':
        content_path(root, proposed.owner_id, document['id']).write_bytes(b'changed')
    else:
        db.execute('DELETE FROM knowledge_chunks')
        db.commit()
    assert existing.verify(document['id'], document['revision'], document['sha256']) == old_status
    assert proposed.verify(document['id'], document['revision'], document['sha256']) == new_status
