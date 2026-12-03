"""Actual imported bytes/index; trusted build metadata remains injected."""
from dataclasses import replace

import pytest

from app.auth import conn
from app.services.course_material_verification import inspect_course_material_version
from app.services.documents import content_path
from app.services.knowledge_index_verification import ALGORITHM_VERSION, IndexMetadata
from helpers import account, client, head


@pytest.fixture
def material(tmp_path, monkeypatch):
    monkeypatch.setenv('DOCUMENT_UPLOAD_ROOT', str(tmp_path))
    user = account('cm004-version@example.com')
    response = client.post('/api/v1/knowledge/text', headers=head(user), json={
        'title': '合成课程资料', 'text': '课程项目需要报告测试结果。' * 90, 'consent': True})
    assert response.status_code == 200, response.text
    result = response.json()['data']
    with conn() as connection:
        row = connection.execute('SELECT * FROM documents WHERE id=?',
                                 (result['document_id'],)).fetchone()
        # Only this synthetic fixture knows the index was just built. Production
        # must not infer metadata from a legacy index's current Document row.
        metadata = IndexMetadata(row['owner_id'], result['id'], row['revision'], row['sha256'],
                                 ALGORITHM_VERSION, '2026-12-02T00:00:00+00:00')
        yield connection, result, metadata, content_path(tmp_path, row['owner_id'], result['document_id']), tmp_path


def inspect(material, **overrides):
    connection, result, metadata, _, root = material
    return inspect_course_material_version(connection, **{
        'owner_id': metadata.owner_id, 'document_id': result['document_id'],
        'expected_revision': metadata.document_revision, 'expected_sha256': metadata.document_sha256,
        'original_root': root, 'read_metadata': lambda c, o, k: metadata, **overrides})


def test_current_saved_version_and_actual_index_are_read_only(material):
    connection, _, metadata, path, _ = material
    before, original = list(connection.iterdump()), path.read_bytes()
    result = inspect(material)
    assert result.status == 'valid' and result.reason == 'INDEX_VERIFIED'
    assert result.version == (metadata.document_revision, metadata.document_sha256)
    assert list(connection.iterdump()) == before and path.read_bytes() == original
    assert not connection.in_transaction


@pytest.mark.parametrize('overrides', [
    {'owner_id': 'another-owner'}, {'document_id': 'missing'},
    {'owner_id': ''}, {'document_id': ''}, {'owner_id': None},
])
def test_denial_never_reads_original_or_metadata(material, monkeypatch, overrides):
    def forbidden(*args):
        pytest.fail('unauthorized document must not be probed')
    monkeypatch.setattr('app.services.knowledge_index_verification.content_path', forbidden)
    result = inspect(material, read_metadata=forbidden, **overrides)
    assert result.status == 'unauthorized' and result.reason == 'DOCUMENT_UNAVAILABLE'
    assert result.version is None


@pytest.mark.parametrize('overrides', [
    {'expected_revision': True}, {'expected_revision': 0}, {'expected_revision': '1'},
    {'expected_sha256': None}, {'expected_sha256': 'invalid'},
])
def test_bad_link_version_is_pending_not_valid(material, overrides):
    result = inspect(material, **overrides)
    assert result.status == 'pending_verification' and result.reason == 'LINK_VERSION_INVALID'
    assert result.version is None


@pytest.mark.parametrize('overrides', [
    {'expected_revision': 2}, {'expected_sha256': '0' * 64},
])
def test_changed_saved_link_stops_before_metadata(material, overrides):
    def forbidden(*args):
        pytest.fail('stale link must not use current metadata')
    result = inspect(material, read_metadata=forbidden, **overrides)
    assert result.status == 'document_changed' and result.reason == 'LINK_DOCUMENT_CHANGED'
    assert result.version is None


@pytest.mark.parametrize('change,status', [
    ('original_missing', 'original_missing'), ('bytes', 'document_changed'),
    ('index_missing', 'index_missing'), ('chunks', 'index_version_unknown'),
    ('metadata', 'index_version_unknown'), ('parsed', 'pending_verification'),
])
def test_real_storage_failures_remain_distinct(material, change, status):
    connection, result, _, path, _ = material
    overrides = {}
    if change == 'original_missing':
        path.unlink()
    elif change == 'bytes':
        path.write_bytes(b'changed private original')
    elif change == 'index_missing':
        connection.execute('DELETE FROM knowledge_chunks WHERE knowledge_id=?', (result['id'],))
    elif change == 'chunks':
        connection.execute("UPDATE knowledge_chunks SET text='modified private chunk' WHERE knowledge_id=?", (result['id'],))
    elif change == 'parsed':
        connection.execute("UPDATE documents SET status='failed' WHERE id=?", (result['document_id'],))
    else:
        overrides['read_metadata'] = None
    before = list(connection.iterdump())
    outcome = inspect(material, **overrides)
    assert outcome.status == status and outcome.version is None
    assert list(connection.iterdump()) == before
    assert str(path) not in str(outcome) and 'private' not in str(outcome)


def test_metadata_for_old_document_is_changed_not_unknown(material):
    metadata = replace(material[2], document_revision=2)
    result = inspect(material, read_metadata=lambda c, o, k: metadata)
    assert result.status == 'document_changed' and result.reason == 'INDEX_DOCUMENT_CHANGED'
    assert result.version is None


def test_original_change_during_metadata_read_is_detected(material):
    def read(c, o, k):
        material[3].write_bytes(b'changed after verification started')
        return material[2]
    assert inspect(material, read_metadata=read).status == 'document_changed'


def test_outer_write_transaction_is_not_committed(material):
    connection, result, _, _, _ = material
    connection.execute('UPDATE knowledge_documents SET title=? WHERE id=?', ('未提交', result['id']))
    assert inspect(material).status == 'valid' and connection.in_transaction
    connection.rollback()
    assert connection.execute('SELECT title FROM knowledge_documents WHERE id=?', (result['id'],)).fetchone()[0] == '合成课程资料'


def test_reader_failure_releases_nested_savepoints_and_preserves_transaction(material):
    connection = material[0]
    connection.execute('UPDATE knowledge_documents SET title=? WHERE id=?', ('未提交', material[1]['id']))
    def broken(*args):
        raise RuntimeError('synthetic metadata failure')
    with pytest.raises(RuntimeError, match='synthetic metadata failure'):
        inspect(material, read_metadata=broken)
    assert connection.in_transaction
    assert inspect(material).status == 'valid'
    connection.rollback()
