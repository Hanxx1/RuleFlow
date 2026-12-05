"""Real v21 discovery and bootstrap on synthetic SQLite databases only."""
from contextlib import closing, contextmanager, nullcontext
import hashlib
import sqlite3
import uuid

import pytest

from app import auth, bootstrap, migration_runner as runner
from app.db_migrations import v021_candidate_storage as payload
from app.migration_runner import MigrationError
from helpers import account, client, head
from test_notice_candidate_storage import stored_setup, publish, decide, restore
from test_notice_candidate_service import setup


def ledger(connection):
    return [tuple(row) for row in connection.execute(
        'SELECT * FROM schema_migrations ORDER BY version')]


def snapshot(connection):
    tables = [row[0] for row in connection.execute(
        "SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name")]
    return {table: sorted((tuple(row) for row in connection.execute(f'SELECT * FROM "{table}"')),
                          key=repr) for table in tables}


def assert_v21(connection):
    assert [row[0] for row in ledger(connection) if row[0] <= 21] == list(range(1, 22))
    upgrade, = [item for item in runner._load_upgrades() if item.version == 21]
    assert (upgrade.version, upgrade.name) == (21, 'candidate_storage')
    assert upgrade.migration.requires == (20,)
    assert upgrade.migration.statements == payload.STATEMENTS
    assert ''.join(upgrade.migration.statements) == payload.SQL
    row = connection.execute('SELECT name,checksum FROM schema_migrations WHERE version=21').fetchone()
    assert tuple(row) == ('candidate_storage', upgrade.checksum)
    assert connection.execute('PRAGMA foreign_keys').fetchone()[0] == 1
    assert connection.execute('PRAGMA foreign_key_check').fetchall() == []
    assert connection.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
    assert not connection.in_transaction


@pytest.mark.parametrize('memory', [False, True])
def test_empty_database_initializes_and_repeated_startup_is_unchanged(tmp_path, monkeypatch, memory):
    monkeypatch.setattr(auth, 'DB', ':memory:' if memory else tmp_path / 'empty.sqlite')
    if memory:
        auth._memory_connection.close()
        auth._memory_connection = None
    auth.init()
    with (closing(auth.conn()) if not memory else nullcontext(auth.conn())) as connection:
        assert [row[0] for row in ledger(connection)] == [1, 2]
    bootstrap.database()
    connection = auth.conn()
    try:
        assert_v21(connection)
        before = list(connection.iterdump())
        assert snapshot(connection)['notice_candidate_sets'] == []
        assert snapshot(connection)['notice_candidates'] == []
        bootstrap.database()
        bootstrap.database()
        assert_v21(connection)
        assert list(connection.iterdump()) == before
        if memory:
            assert auth.conn() is connection
    finally:
        if not memory:
            connection.close()


def bind_v20_document(connection, owner_id, case_id, document_id, source_name):
    """Populate only the historical columns while assembling the pre-upgrade fixture."""
    rows = connection.execute(
        'SELECT id,text,locator,page FROM document_lines WHERE owner_id=? AND document_id=? ORDER BY line_number',
        (owner_id, document_id)).fetchall()
    evidence = []
    for row in rows:
        evidence_id = 'block:' + str(uuid.uuid5(uuid.NAMESPACE_URL, f'{case_id}:{row["id"]}'))
        connection.execute(
            'INSERT INTO evidence(id,owner_id,case_id,source_name,text,locator,page,created_at) VALUES(?,?,?,?,?,?,?,?)',
            (evidence_id, owner_id, case_id, source_name, row['text'], row['locator'], row['page'], '2026-01-01T00:00:00Z'))
        connection.execute('INSERT INTO evidence_lines(owner_id,evidence_id,document_id,line_id) VALUES(?,?,?,?)',
                           (owner_id, evidence_id, document_id, row['id']))
        evidence.append((evidence_id, row['text']))
    return evidence


@pytest.fixture
def v20(tmp_path, monkeypatch):
    path = tmp_path / 'legacy-v20.sqlite'
    monkeypatch.setattr(auth, 'DB', path)
    # Use the unchanged production legacy bootstrap, without invoking v21+.
    # Do not manufacture v20 by dropping v21 tables from a new database.
    with monkeypatch.context() as legacy:
        legacy.setattr(bootstrap, 'apply_schema_upgrades', lambda connection: None)
        legacy.setattr('app.main.bind_document', bind_v20_document)
        bootstrap.database()
        owner = account('upgrade@example.com')
        headers = head(owner)
        raw = b'Synthetic legacy original\nPlease submit the application.'
        response = client.post('/api/v1/imports/files', headers=headers, data={'consent': 'true'},
            files={'files': ('legacy.txt', raw, 'text/plain')})
        assert response.status_code == 200
        original, = response.json()['data']
        response = client.post('/api/v1/import-batches', headers=headers, json={})
        assert response.status_code == 200
        batch = '/api/v1/import-batches/' + response.json()['data']['id']
        response = client.post(batch + '/sources/files', headers=headers, data={'consent': 'true'},
            files={'files': ('batch.txt', raw, 'text/plain')})
        assert response.status_code == 200
        response = client.post(batch + '/analyze', headers=headers)
        assert response.status_code == 200
    with closing(auth.conn()) as connection:
        assert [row[0] for row in ledger(connection)] == list(range(1, 21))
        before = snapshot(connection)
        # Match D's old-column projection: later rebuilds may append columns.
        columns = {table: [row[1] for row in connection.execute(f'PRAGMA table_info("{table}")')]
                   for table in before}
        assert before['import_batches'] and before['source_documents'] and before['evidence_lines']
        assert 'notice_candidate_sets' not in before
    return path, before, headers, original, raw, batch, response.json()['data'], columns


def test_populated_v20_upgrade_preserves_all_old_rows_and_original_access(v20):
    path, before, headers, original, raw, batch, analyzed, columns = v20
    bootstrap.database()
    with closing(auth.conn()) as connection:
        assert_v21(connection)
        after = snapshot(connection)
        projected = {table: sorted((tuple(row) for row in connection.execute(
            'SELECT ' + ','.join(f'"{column}"' for column in names) + f' FROM "{table}"')), key=repr)
            for table, names in columns.items() if table != 'schema_migrations'}
        assert projected == {
            table: values for table, values in before.items() if table != 'schema_migrations'}
        assert sorted(ledger(connection)[:20], key=repr) == before['schema_migrations']
        assert after['notice_candidate_sets'] == after['notice_candidates'] == []
        upgraded_dump = list(connection.iterdump())
    bootstrap.database()
    bootstrap.database()
    with closing(auth.conn()) as connection:
        assert list(connection.iterdump()) == upgraded_dump
    assert client.get(batch, headers=headers).json()['data'] == analyzed
    response = client.get('/api/v1/documents/' + original['document_id'] + '/content', headers=headers)
    assert response.status_code == 200
    assert hashlib.sha256(response.content).digest() == hashlib.sha256(raw).digest()


def test_v21_checks_allow_a_later_migration(v20, monkeypatch):
    # Synthetic successor only: do not import or implement D's v22 here.
    upgrades = runner._load_upgrades()
    successor = runner._Upgrade(upgrades[-1].version + 1, 'successor_probe',
        runner.Migration(statements=('CREATE TABLE successor_probe(id INTEGER)',),
                         requires=(21,)), 'synthetic-successor-checksum')
    monkeypatch.setattr(runner, '_load_upgrades', lambda: (*upgrades, successor))
    test_populated_v20_upgrade_preserves_all_old_rows_and_original_access(v20)
    with closing(auth.conn()) as connection:
        assert connection.execute('SELECT name FROM schema_migrations WHERE version=?',
                                  (successor.version,)).fetchone()[0] == 'successor_probe'


def test_ledger_write_failure_rolls_back_real_payload_and_retry_succeeds(v20):
    _, before, *_ = v20
    with closing(auth.conn()) as connection:
        connection.execute("""CREATE TRIGGER reject_v21 BEFORE INSERT ON schema_migrations
            WHEN NEW.version=21 BEGIN SELECT RAISE(ABORT,'synthetic ledger failure'); END""")
        dump = list(connection.iterdump())
    with pytest.raises(MigrationError, match='v21 failed'):
        bootstrap.database()
    with closing(auth.conn()) as connection:
        assert list(connection.iterdump()) == dump
        assert snapshot(connection) == before
        connection.execute('DROP TRIGGER reject_v21')
    bootstrap.database()
    with closing(auth.conn()) as connection:
        assert_v21(connection)


@pytest.mark.parametrize('field', ['name', 'checksum'])
def test_startup_rejects_changed_v21_ledger_without_rewriting_it(tmp_path, monkeypatch, field):
    monkeypatch.setattr(auth, 'DB', tmp_path / 'mismatch.sqlite')
    bootstrap.database()
    with closing(auth.conn()) as connection:
        with connection:
            connection.execute(f"UPDATE schema_migrations SET {field}='changed' WHERE version=21")
        before = list(connection.iterdump())
    with pytest.raises(MigrationError, match='name or checksum mismatch for v21'):
        bootstrap.database()
    with closing(auth.conn()) as connection:
        assert list(connection.iterdump()) == before


def test_saved_candidates_and_decisions_survive_file_restart(stored_setup, tmp_path, monkeypatch):
    result = publish(stored_setup)
    decide(stored_setup, result)
    expected = restore(stored_setup, result)
    path = tmp_path / 'stored.sqlite'
    with closing(sqlite3.connect(path)) as connection:
        stored_setup[1].backup(connection)
        before = list(connection.iterdump())
    monkeypatch.setattr(auth, 'DB', path)
    bootstrap.database()
    bootstrap.database()
    with closing(auth.conn()) as connection:
        assert_v21(connection)
        assert list(connection.iterdump()) == before
    from app.services.notice_candidate_storage import read_candidate_set

    @contextmanager
    def reopen():
        with closing(auth.conn()) as connection:
            yield connection

    kwargs = stored_setup[0]
    restored = read_candidate_set(reopen, owner_id=kwargs['owner_id'], set_id=result['id'],
                                 original_root=kwargs['original_root'])
    assert restored == expected
