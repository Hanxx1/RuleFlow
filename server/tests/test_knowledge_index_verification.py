"""RF-050 verification against actual imports; build metadata is injected.

No formal metadata table/migration is installed by this internal slice.
"""
from dataclasses import asdict, replace
import json

import pytest

from app.auth import conn
from app.services.documents import content_path
from app.services.knowledge_index_verification import (
    ALGORITHM_VERSION, IndexMetadata, verify_knowledge_index,
)
from helpers import account, client, head


@pytest.fixture
def indexed(tmp_path, monkeypatch):
    monkeypatch.setenv('DOCUMENT_UPLOAD_ROOT', str(tmp_path))
    user = account('rf050-index@example.com')
    response = client.post('/api/v1/knowledge/text', headers=head(user), json={
        'title': '合成奖学金资料', 'text': '奖学金申请需核对专业排名。' * 80 + '\n请提交申请表。', 'consent': True})
    assert response.status_code == 200, response.text
    result = response.json()['data']
    with conn() as connection:
        document = connection.execute('SELECT * FROM documents WHERE id=?', (result['document_id'],)).fetchone()
        # This fixture knows the index was just built. It simulates a future
        # build-time metadata repository, never a legacy backfill in production.
        metadata = IndexMetadata(document['owner_id'], result['id'], document['revision'],
                                 document['sha256'], ALGORITHM_VERSION, '2026-12-01T00:00:00+00:00')
        path = content_path(tmp_path, metadata.owner_id, result['document_id'])
        yield connection, result, metadata, path, tmp_path


def check(indexed, metadata_reader=None, **patch):
    connection, result, metadata, _, root = indexed
    return verify_knowledge_index(connection, **{
        'owner_id': metadata.owner_id, 'document_id': result['document_id'],
        'original_root': root, 'read_metadata': metadata_reader or (lambda c, o, k: metadata), **patch})


def test_current_index_requires_bytes_lines_chunks_and_build_metadata(indexed):
    connection, _, metadata, path, _ = indexed
    before, original = list(connection.iterdump()), path.read_bytes()
    calls = []

    def read(current, owner, knowledge):
        calls.append((current is connection, owner, knowledge))
        return metadata

    result = check(indexed, read)
    assert result.status == 'valid' and result.reason == 'INDEX_VERIFIED'
    assert result.version == (metadata.document_revision, metadata.document_sha256)
    assert calls == [(True, metadata.owner_id, metadata.knowledge_id)]
    assert list(connection.iterdump()) == before and path.read_bytes() == original
    assert not connection.in_transaction


@pytest.mark.parametrize('reader', [None, lambda c, o, k: None])
def test_legacy_index_is_unknown_even_when_its_contents_are_identical(indexed, reader):
    connection = indexed[0]
    before = list(connection.iterdump())
    result = check(indexed, read_metadata=reader)
    assert result.status == 'index_version_unknown' and result.version is None
    assert result.reason == 'INDEX_METADATA_UNAVAILABLE'
    assert list(connection.iterdump()) == before


def test_unowned_or_absent_document_never_probes_files_or_metadata(indexed, monkeypatch):
    def forbidden(*args):
        pytest.fail('must not access unauthorized originals or metadata')
    monkeypatch.setattr('app.services.knowledge_index_verification.content_path', forbidden)
    for patch in ({'owner_id': 'other-owner'}, {'document_id': 'absent-document'}):
        result = check(indexed, forbidden, **patch)
        assert result.status == 'unavailable' and result.version is None
        assert result.reason == 'DOCUMENT_UNAVAILABLE'


@pytest.mark.parametrize('change', ['missing', 'bytes', 'size', 'status'])
def test_original_and_document_failures_do_not_expose_a_usable_index(indexed, change):
    connection, result, _, path, _ = indexed
    if change == 'missing':
        path.unlink()
    elif change == 'bytes':
        path.write_bytes(b'changed private bytes')
    elif change == 'size':
        connection.execute('UPDATE documents SET size=size+1 WHERE id=?', (result['document_id'],))
    else:
        connection.execute("UPDATE documents SET status='failed' WHERE id=?", (result['document_id'],))
    outcome = check(indexed)
    expected = {'missing': 'original_missing', 'bytes': 'document_changed',
                'size': 'document_changed', 'status': 'unavailable'}[change]
    assert outcome.status == expected and outcome.version is None
    assert str(path) not in str(outcome) and 'private bytes' not in str(outcome)


@pytest.mark.parametrize('patch', [
    {'owner_id': 'other'}, {'knowledge_id': 'other'}, {'document_revision': True},
    {'document_revision': 0}, {'document_sha256': 'not-a-hash'},
    {'algorithm_version': 'unrecognized'}, {'indexed_at': 'not-a-date'},
    {'indexed_at': '2026-12-01T00:00:00'},
])
def test_wrong_identity_or_malformed_metadata_is_unknown(indexed, patch):
    invalid = replace(indexed[2], **patch)
    outcome = check(indexed, lambda c, o, k: invalid)
    assert outcome.status == 'index_version_unknown' and outcome.version is None
    assert outcome.reason == 'INDEX_METADATA_INVALID'


def test_plain_client_shaped_metadata_is_not_a_trusted_record(indexed):
    outcome = check(indexed, lambda c, o, k: asdict(indexed[2]))
    assert outcome.reason == 'INDEX_METADATA_INVALID' and outcome.version is None


@pytest.mark.parametrize('patch', [{'document_revision': 2}, {'document_sha256': '0' * 64}])
def test_index_for_a_different_document_version_is_stale(indexed, patch):
    outcome = check(indexed, lambda c, o, k: replace(indexed[2], **patch))
    assert outcome.status == 'document_changed' and outcome.version is None
    assert outcome.reason == 'INDEX_DOCUMENT_CHANGED'


@pytest.mark.parametrize('column,value', [
    ('text', '错误索引正文'), ('line_ids_json', 'not-json'),
    ('line_ids_json', json.dumps(['other-line'])), ('line_ids_json', '{}'),
    ('page', 99), ('chunk_index', 99), ('index_version', 'different-algorithm'),
])
def test_tampered_chunks_are_not_verified_by_matching_document_metadata(indexed, column, value):
    connection = indexed[0]
    chunk_id = connection.execute('SELECT id FROM knowledge_chunks ORDER BY chunk_index LIMIT 1').fetchone()[0]
    # The SQL identifier is fixed by this test's parameter list, never user data.
    connection.execute(f'UPDATE knowledge_chunks SET {column}=? WHERE id=?', (value, chunk_id))
    outcome = check(indexed)
    assert outcome.status == 'index_version_unknown' and outcome.version is None
    assert outcome.reason == 'INDEX_CONTENT_MISMATCH'


@pytest.mark.parametrize('missing', ['knowledge', 'all_chunks', 'one_chunk', 'lines'])
def test_missing_index_or_source_parts_are_reported_without_repair(indexed, missing):
    connection, result, metadata, _, _ = indexed
    if missing == 'knowledge':
        connection.execute('DELETE FROM knowledge_chunks WHERE knowledge_id=?', (metadata.knowledge_id,))
        connection.execute('DELETE FROM knowledge_documents WHERE id=?', (metadata.knowledge_id,))
    elif missing == 'all_chunks':
        connection.execute('DELETE FROM knowledge_chunks WHERE knowledge_id=?', (metadata.knowledge_id,))
    elif missing == 'one_chunk':
        connection.execute('DELETE FROM knowledge_chunks WHERE id=(SELECT id FROM knowledge_chunks LIMIT 1)')
    else:
        connection.execute('DELETE FROM document_lines WHERE document_id=?', (result['document_id'],))
    before = list(connection.iterdump())
    outcome = check(indexed)
    assert outcome.status == ('index_missing' if missing in {'knowledge', 'all_chunks'} else 'index_version_unknown')
    assert outcome.version is None and list(connection.iterdump()) == before


def test_changed_parsed_lines_are_not_silently_accepted(indexed):
    connection = indexed[0]
    connection.execute("UPDATE document_lines SET text='新解析内容' WHERE line_number=1")
    outcome = check(indexed)
    assert outcome.reason == 'INDEX_CONTENT_MISMATCH' and outcome.version is None


def test_original_changed_during_verification_is_rechecked_before_success(indexed):
    def read(c, owner, knowledge):
        indexed[3].write_bytes(b'changed after first probe')
        return indexed[2]
    outcome = check(indexed, read)
    assert outcome.status == 'document_changed' and outcome.version is None


def test_nested_read_does_not_commit_or_rollback_the_callers_transaction(indexed):
    connection, result, _, _, _ = indexed
    connection.execute('UPDATE knowledge_documents SET title=? WHERE id=?', ('未提交标题', result['id']))
    assert connection.in_transaction
    assert check(indexed).status == 'valid'
    assert connection.in_transaction
    connection.rollback()
    assert connection.execute('SELECT title FROM knowledge_documents WHERE id=?', (result['id'],)).fetchone()[0] == '合成奖学金资料'


def test_reader_error_releases_savepoint_without_hiding_the_failure(indexed):
    connection = indexed[0]
    def broken(*args):
        raise RuntimeError('synthetic repository failure')
    with pytest.raises(RuntimeError, match='repository failure'):
        check(indexed, broken)
    assert not connection.in_transaction
    assert check(indexed).status == 'valid'


@pytest.mark.parametrize('column,value', [('revision', 0), ('sha256', 'invalid')])
def test_invalid_document_version_never_reaches_original_probe(indexed, monkeypatch, column, value):
    def forbidden(*args):
        pytest.fail('invalid version must not be probed')
    connection, result, _, _, _ = indexed
    connection.execute(f'UPDATE documents SET {column}=? WHERE id=?', (value, result['document_id']))
    monkeypatch.setattr('app.services.knowledge_index_verification.content_path', forbidden)
    outcome = check(indexed)
    assert outcome.reason == 'DOCUMENT_VERSION_INVALID' and outcome.version is None


def test_original_hashing_stops_at_the_byte_budget(indexed, monkeypatch):
    monkeypatch.setattr('app.services.knowledge_index_verification._MAX_ORIGINAL_BYTES', 10)
    outcome = check(indexed)
    assert outcome.reason == 'ORIGINAL_SIZE_EXCEEDED' and outcome.version is None


def test_character_budget_rejects_excessive_source_before_building_chunks(indexed, monkeypatch):
    def forbidden(*args):
        pytest.fail('over-limit sources must not be chunked')
    indexed[0].execute('UPDATE document_lines SET text=? WHERE line_number=1', ('甲' * 500001,))
    monkeypatch.setattr('app.services.knowledge_index_verification.chunk_lines', forbidden)
    outcome = check(indexed)
    assert outcome.reason == 'INDEX_SOURCE_INVALID' and outcome.version is None
