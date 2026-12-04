"""Pending v23 rehearsal only: no module is installed in schema_upgrades.

The temporary registry uses the exact reviewed v24 payload under the proposed
v23 identity. These tests do not constitute production registration approval.
"""
from contextlib import closing, contextmanager
from importlib import invalidate_caches
from pathlib import Path
import sqlite3
import sys

import pytest

from app import auth, bootstrap, migration_runner as runner, schema_upgrades
from app.db_migrations import v024_confirmation_mapping as payload
from app.services.notice_candidate_storage import read_candidate_set
from helpers import client
from test_notice_candidate_confirmation import arguments
from test_notice_candidate_service import setup
from test_notice_candidate_storage import stored_setup, publish, decide
from test_v022_task_evidence_scope import old_database


TABLES = ('notice_candidate_confirmations', 'notice_candidate_case_links',
          'notice_candidate_evidence_links')


@pytest.fixture
def pending_registry(tmp_path, monkeypatch):
    """Exercise the real loader/checksum/runner, but only in a pytest directory."""
    path = tmp_path / 'pending-registry'
    path.mkdir()
    name = 'app.schema_upgrades.v023_confirmation_mapping'
    assert name not in sys.modules
    shipped = runner._load_upgrades()
    assert [item.version for item in shipped] == [21, 22]
    (path / 'v023_confirmation_mapping.py').write_text(
        'from app.db_migrations.v024_confirmation_mapping import STATEMENTS\n'
        'from app.migration_runner import Migration\n'
        'MIGRATION = Migration(requires=(21,22), statements=STATEMENTS)\n', encoding='utf-8')
    monkeypatch.setattr(schema_upgrades, '__path__', [*schema_upgrades.__path__, str(path)])
    invalidate_caches()
    runner._load_upgrades.cache_clear()
    try:
        upgrades = runner._load_upgrades()
        assert [item.version for item in upgrades] == [21, 22, 23]
        assert upgrades[:2] == shipped
        upgrade = upgrades[-1]
        assert upgrade.name == 'confirmation_mapping'
        assert upgrade.migration.requires == (21, 22)
        assert upgrade.migration.statements == payload.STATEMENTS
        yield upgrade
    finally:
        sys.modules.pop(name, None)
        runner._load_upgrades.cache_clear()


def ledger(db):
    return [tuple(row) for row in db.execute('SELECT * FROM schema_migrations ORDER BY version')]


def healthy(db):
    assert not db.in_transaction
    assert db.execute('PRAGMA foreign_keys').fetchone()[0] == 1
    assert db.execute('PRAGMA foreign_key_check').fetchall() == []
    assert db.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'


def registered(db, upgrade):
    assert [row[0] for row in ledger(db)] == list(range(1, 24))
    assert tuple(db.execute('SELECT name,checksum FROM schema_migrations WHERE version=23').fetchone()) == (
        upgrade.name, upgrade.checksum)
    assert len(upgrade.checksum) == 64
    for table in TABLES:
        assert db.execute("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?", (table,)).fetchone()
    assert not db.execute("SELECT 1 FROM sqlite_schema WHERE name IN ('ai_operations','ai_attempts')").fetchall()
    healthy(db)


@pytest.mark.parametrize('memory', [True, False])
def test_sandbox_empty_startup_registers_and_restarts_unchanged(tmp_path, monkeypatch, pending_registry, memory):
    monkeypatch.setattr(auth, 'DB', ':memory:' if memory else tmp_path / 'fresh.sqlite')
    if memory:
        auth._memory_connection.close()
        auth._memory_connection = None
    auth.init()
    db = auth.conn()
    try:
        assert [row[0] for row in ledger(db)] == [1, 2]
        bootstrap.database()
        registered(db, pending_registry)
        assert all(db.execute(f'SELECT count(*) FROM {table}').fetchone()[0] == 0 for table in TABLES)
        before = list(db.iterdump())
        bootstrap.database()
        bootstrap.database()
        assert list(db.iterdump()) == before
        registered(db, pending_registry)
    finally:
        if not memory:
            db.close()


def test_sandbox_nonempty_v20_upgrades_preserve_rows_files_and_old_ids(old_database, pending_registry, tmp_path):
    db, rehearsal, columns, original = old_database
    files = rehearsal['files_sha'](tmp_path)
    assert len(files) == 2
    assert [row[0] for row in ledger(db)] == list(range(1, 21))
    bootstrap.database()
    registered(db, pending_registry)
    assert rehearsal['rows'](db, columns) == original
    assert rehearsal['files_sha'](tmp_path) == files
    assert db.execute('SELECT id,status,case_id FROM tasks ORDER BY id').fetchall() == [
        ('t1', 'done', 'c1'), ('t2', 'todo', 'c1')]
    before = list(db.iterdump())
    db_path = Path(auth.DB)
    bootstrap.database()
    with closing(sqlite3.connect(db_path)) as reopened:
        reopened.execute('PRAGMA foreign_keys=ON')
        registered(reopened, pending_registry)
        assert list(reopened.iterdump()) == before
        assert rehearsal['rows'](reopened, columns) == original
    assert rehearsal['files_sha'](tmp_path) == files


@pytest.fixture
def populated_v22(old_database):
    db, *_ = old_database
    runner.apply_schema_upgrades(db)
    assert ledger(db)[-1][0] == 22
    return old_database


@pytest.mark.parametrize('fault', ['ledger', 'ddl'])
def test_sandbox_failure_rolls_back_schema_and_ledger_then_retries(populated_v22, pending_registry, fault):
    db, rehearsal, columns, original = populated_v22
    old_ledger = ledger(db)
    if fault == 'ledger':
        db.execute("""CREATE TRIGGER refuse_confirmation_version BEFORE INSERT ON schema_migrations
            WHEN NEW.version=23 BEGIN SELECT RAISE(ABORT,'injected v23 ledger failure'); END""")
    else:
        # This collision is reached after the first two payload tables/index
        # have been created: rollback must remove them and keep this old table.
        db.execute('CREATE TABLE notice_candidate_evidence_links(marker TEXT)')
        db.execute("INSERT INTO notice_candidate_evidence_links VALUES('keep me')")
    db.commit()
    before = list(db.iterdump())
    with pytest.raises(runner.MigrationError, match='v23 failed'):
        bootstrap.database()
    assert list(db.iterdump()) == before
    assert ledger(db) == old_ledger
    assert rehearsal['rows'](db, columns) == original
    healthy(db)
    db.execute('DROP TRIGGER refuse_confirmation_version' if fault == 'ledger'
               else 'DROP TABLE notice_candidate_evidence_links')
    db.commit()
    bootstrap.database()
    registered(db, pending_registry)
    assert ledger(db)[:22] == old_ledger
    assert rehearsal['rows'](db, columns) == original


@pytest.mark.parametrize('field', ['name', 'checksum'])
def test_sandbox_changed_applied_identity_stops_without_rewrite(populated_v22, pending_registry, field):
    db, *_ = populated_v22
    bootstrap.database()
    db.execute(f"UPDATE schema_migrations SET {field}='changed-by-fixture' WHERE version=23")
    db.commit()
    before = list(db.iterdump())
    with pytest.raises(runner.MigrationError, match='name or checksum mismatch for v23'):
        bootstrap.database()
    assert list(db.iterdump()) == before
    healthy(db)


def test_sandbox_saved_decision_upgrades_then_confirms_and_recovers_after_restart(
        stored_setup, pending_registry, tmp_path, monkeypatch):
    kwargs, source_db, _ = stored_setup
    saved = publish(stored_setup)
    decide(stored_setup, saved)
    previous_ledger = ledger(source_db)
    assert previous_ledger[-1][0] == 22
    db_path = tmp_path / 'saved-v22.sqlite'
    with closing(sqlite3.connect(db_path)) as copy:
        source_db.backup(copy)
    monkeypatch.setattr(auth, 'DB', db_path)

    @contextmanager
    def reopen():
        with closing(auth.conn()) as db:
            yield db

    bootstrap.database()
    bootstrap.database()
    with reopen() as db:
        registered(db, pending_registry)
        assert ledger(db)[:22] == previous_ledger
        assert [tuple(row) for row in db.execute('SELECT * FROM notice_candidate_sets')] == [
            tuple(row) for row in source_db.execute('SELECT * FROM notice_candidate_sets')]
        assert [tuple(row) for row in db.execute('SELECT * FROM notice_candidates ORDER BY id')] == [
            tuple(row) for row in source_db.execute('SELECT * FROM notice_candidates ORDER BY id')]
    restored = read_candidate_set(reopen, owner_id=kwargs['owner_id'], set_id=saved['id'],
                                  original_root=kwargs['original_root'])
    assert restored['candidates'][0]['decision_revision'] == 1
    assert restored['candidates'][0]['decision']['title'] == '人工核对标题'
    args = arguments((kwargs, source_db, saved))
    headers = {'Authorization': 'Bearer ' + auth.issue(kwargs['owner_id'], 'access')}
    item = saved['candidates'][0]
    path = f"/api/v1/notice-candidate-sets/{saved['id']}/candidates/{item['id']}/confirm"
    response = client.post(path, headers=headers, json=args['request'])
    assert response.status_code == 200, response.text
    receipt = response.json()['data']
    assert response.headers['cache-control'] == 'no-store'
    with reopen() as db:
        assert db.execute('SELECT count(*) FROM tasks').fetchone()[0] == 0
        before_restart = list(db.iterdump())
    bootstrap.database()
    recovered = client.get('/api/v1/notice-candidate-confirmations/confirm-1', headers=headers)
    assert recovered.status_code == 200 and recovered.json()['data'] == receipt
    assert client.post(path, headers=headers, json=args['request']).json()['data'] == receipt
    with reopen() as db:
        assert list(db.iterdump()) == before_restart
        registered(db, pending_registry)
    case_id = receipt['case_id']
    review_response = client.get(f'/api/v1/cases/{case_id}/reviews', headers=headers)
    assert review_response.status_code == 200
    review = review_response.json()['data']
    actions = [action['id'] for action in review['candidate']['actions']]
    assert actions
    confirmed = client.post(f'/api/v1/cases/{case_id}/confirm', headers=headers,
                            json={'revision': review['revision'], 'action_ids': actions,
                                  'no_deadline': True, 'consent': True})
    assert confirmed.status_code == 200, confirmed.text
    with reopen() as db:
        tasks = [tuple(row) for row in db.execute('SELECT id,owner_id,case_id,status FROM tasks ORDER BY id')]
        assert len(tasks) == len(actions)
        assert all(row[1:3] == (kwargs['owner_id'], case_id) for row in tasks)
    bootstrap.database()
    assert client.get('/api/v1/notice-candidate-confirmations/confirm-1', headers=headers).json()['data'] == receipt
    with reopen() as db:
        assert [tuple(row) for row in db.execute('SELECT id,owner_id,case_id,status FROM tasks ORDER BY id')] == tasks
        registered(db, pending_registry)
    # The source v22 copy is not migrated or populated with formal resources.
    assert ledger(source_db) == previous_ledger
    assert source_db.execute('SELECT count(*) FROM cases').fetchone()[0] == 0
