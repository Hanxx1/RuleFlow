"""Real SQLite transactions and concurrent budgets; no Provider/network."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
import sqlite3

import pytest

from app import auth, migration_runner as runner
from app.services import ai_ledger as ledger
from helpers import account
from test_v022_task_evidence_scope import old_database


INPUT = {'capability': 'notice_candidates', 'schema_version': 1, 'input': 'private synthetic input',
         'privacy_version': 1, 'prompt_version': 1, 'model_parameters': {'model': 'synthetic', 'temperature': 0}}


@pytest.fixture
def storage(tmp_path):
    account('ledger-one@example.com')
    c = auth.conn()
    owner = c.execute('SELECT id FROM users').fetchone()[0]
    path = tmp_path/'ledger.db'
    with sqlite3.connect(path) as saved:
        c.backup(saved)
    @contextmanager
    def open_connection():
        db = sqlite3.connect(path, timeout=10)
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA foreign_keys=ON')
        try:
            yield db
        finally:
            db.close()
    return open_connection, owner


def claim(storage, key='one', **kwargs):
    open_connection, owner = storage
    return ledger.claim(open_connection, owner_id=owner, operation_key=key,
                        purpose='notice_preview', normalized_input=INPUT, **kwargs)


def reserve(storage, lease, policy=None):
    return ledger.reserve_attempt(storage[0], lease, provider_model='synthetic', request={'model': 'synthetic'},
        budget_reader=lambda *args: policy if policy is not None else ledger.Budget('test', 10, 15, 6))


def dump(storage):
    with storage[0]() as c:
        return list(c.iterdump())


def second_owner(storage):
    account('ledger-two@example.com')
    with storage[0]() as c:
        other = dict(auth.conn().execute('SELECT * FROM users WHERE id<>?', (storage[1],)).fetchone())
        columns = ','.join(other)
        c.execute(f"INSERT INTO users({columns}) VALUES({','.join('?' for _ in other)})", tuple(other.values()))
        c.commit()
    return other['id']


def test_replay_digest_conflict_owner_scope_and_no_plaintext(storage):
    lease = claim(storage)
    with pytest.raises(ledger.LedgerError, match='AI_OPERATION_RUNNING'):
        claim(storage)
    number = reserve(storage, lease)
    ledger.finish_attempt(storage[0], lease, number, outcome='success', charged_units=3,
                          result=ledger.ResultPointer('candidate_set', 'set-one'))
    before = dump(storage)
    assert claim(storage) == {'kind': 'candidate_set', 'id': 'set-one'}
    with pytest.raises(ledger.LedgerError, match='AI_OPERATION_KEY_CONFLICT'):
        ledger.claim(storage[0], owner_id=storage[1], operation_key='one', purpose='notice_preview',
                     normalized_input={**INPUT, 'privacy_version': 2})
    assert dump(storage) == before
    assert 'private synthetic input' not in '\n'.join(before)
    second = ledger.claim(storage[0], owner_id=second_owner(storage), operation_key='one', purpose='notice_preview', normalized_input=INPUT)
    assert isinstance(second, ledger.Lease) and second.token != lease.token


def test_budget_concurrency_and_unknown_reservation_are_conservative(storage):
    leases = [claim(storage, str(n)) for n in range(2)]
    def start(lease):
        try:
            return reserve(storage, lease)
        except ledger.LedgerError as exc:
            return str(exc)
    with ThreadPoolExecutor(max_workers=2) as pool:
        outcomes = list(pool.map(start, leases))
    assert sorted(str(value) for value in outcomes) == ['1', 'AI_BUDGET_EXCEEDED']
    won = leases[outcomes.index(1)]
    ledger.finish_attempt(storage[0], won, 1, outcome='unknown')
    with pytest.raises(ledger.LedgerError, match='AI_OPERATION_UNCERTAIN'):
        claim(storage, won.operation_key, retry_failed=True)
    with pytest.raises(ledger.LedgerError, match='AI_BUDGET_EXCEEDED'):
        reserve(storage, leases[outcomes.index('AI_BUDGET_EXCEEDED')])
    with storage[0]() as c:
        assert tuple(c.execute('SELECT state,reserved_units,charged_units FROM ai_attempts').fetchone()) == ('unknown', 6, None)


def test_global_budget_also_counts_other_owners(storage):
    lease = claim(storage)
    reserve(storage, lease, ledger.Budget('global', 100, 10, 6))
    other = ledger.claim(storage[0], owner_id=second_owner(storage), operation_key='one',
                         purpose='notice_preview', normalized_input=INPUT)
    # Each owner fits independently; the shared bucket still blocks the second.
    with pytest.raises(ledger.LedgerError, match='AI_BUDGET_EXCEEDED'):
        reserve(storage, other, ledger.Budget('global', 100, 10, 6))


def test_failed_but_billed_attempt_keeps_usage_and_requires_explicit_retry(storage):
    lease = claim(storage)
    number = reserve(storage, lease)
    with pytest.raises(ledger.LedgerError, match='AI_ATTEMPT_EXISTS'):
        ledger.release_unsent_claim(storage[0], lease)
    ledger.finish_attempt(storage[0], lease, number, outcome='failed', charged_units=4)
    with pytest.raises(ledger.LedgerError, match='AI_OPERATION_FAILED'):
        claim(storage)
    newer = claim(storage, retry_failed=True)
    assert reserve(storage, newer) == 2
    with storage[0]() as c:
        assert tuple(c.execute('SELECT state,charged_units FROM ai_attempts WHERE attempt_no=1').fetchone()) == ('settled', 4)


def test_only_one_claim_can_execute(storage):
    def execute(_):
        try:
            return claim(storage)
        except ledger.LedgerError as exc:
            return str(exc)
    with ThreadPoolExecutor(max_workers=2) as pool:
        values = list(pool.map(execute, range(2)))
    assert sum(isinstance(value, ledger.Lease) for value in values) == 1
    assert 'AI_OPERATION_RUNNING' in values


def test_proven_unsent_retry_rotates_token_and_retains_attempt_history(storage):
    lease = claim(storage)
    number = reserve(storage, lease)
    ledger.finish_attempt(storage[0], lease, number, outcome='not_sent')
    newer = claim(storage, retry_failed=True)
    assert newer.token != lease.token
    before = dump(storage)
    with pytest.raises(ledger.LedgerError, match='AI_EXECUTION_STALE'):
        reserve(storage, lease)
    assert dump(storage) == before
    number = reserve(storage, newer)
    assert number == 2
    ledger.finish_attempt(storage[0], newer, number, outcome='success', charged_units=11,
                          result=ledger.ResultPointer('candidate_set', 'set'))
    # Actual over-reservation is recorded, and blocks the next account request.
    with pytest.raises(ledger.LedgerError, match='AI_BUDGET_EXCEEDED'):
        reserve(storage, claim(storage, 'another'))
    with storage[0]() as c:
        assert [tuple(row) for row in c.execute('SELECT attempt_no,state,charged_units FROM ai_attempts ORDER BY attempt_no')] == [(1, 'released', None), (2, 'settled', 11)]


def test_unconfigured_policy_and_invalid_units_fail_closed(storage):
    lease = claim(storage)
    with pytest.raises(ledger.LedgerError, match='AI_BUDGET_UNCONFIGURED'):
        ledger.reserve_attempt(storage[0], lease, provider_model='synthetic', request={}, budget_reader=lambda *args: None)
    with pytest.raises(ledger.LedgerError, match='AI_LEDGER_BUDGET_INVALID'):
        reserve(storage, lease, ledger.Budget('test', 10, 10, True))
    with storage[0]() as c:
        assert c.execute('SELECT COUNT(*) FROM ai_attempts').fetchone()[0] == 0
    ledger.release_unsent_claim(storage[0], lease)
    assert isinstance(claim(storage, retry_failed=True), ledger.Lease)


def test_success_and_receipt_failure_roll_back_together(storage):
    lease = claim(storage)
    number = reserve(storage, lease)
    with storage[0]() as c:
        c.execute("CREATE TRIGGER fail_receipt BEFORE UPDATE ON ai_operations WHEN NEW.state='succeeded' "
                  "BEGIN SELECT RAISE(ABORT,'receipt failure'); END")
        c.commit()
    before = dump(storage)
    with pytest.raises(sqlite3.IntegrityError, match='receipt failure'):
        ledger.finish_attempt(storage[0], lease, number, outcome='success', charged_units=4,
                              result=ledger.ResultPointer('candidate_set', 'set'))
    assert dump(storage) == before
    with pytest.raises(ledger.LedgerError, match='AI_ATTEMPT_PENDING'):
        reserve(storage, lease)


def test_budget_reader_runs_inside_lock_and_host_sends_after_commit(storage):
    lease = claim(storage)
    def reader(c, owner, purpose, model):
        assert c.in_transaction and owner == storage[1]
        assert purpose == 'notice_preview' and model == 'synthetic'
        return ledger.Budget('test', 10, 10, 5)
    number = ledger.reserve_attempt(storage[0], lease, provider_model='synthetic', request={}, budget_reader=reader)
    # A separate connection sees the committed reservation before any fake call.
    with storage[0]() as c:
        assert c.execute("SELECT state FROM ai_attempts WHERE attempt_no=?", (number,)).fetchone()[0] == 'in_flight'


def test_v24_upgrades_nonempty_v20_preserving_old_rows_and_files(old_database, tmp_path):
    c, rehearsal, columns, original = old_database
    files = rehearsal['files_sha'](tmp_path)
    runner.apply_schema_upgrades(c)
    before = [tuple(row) for row in c.execute('SELECT * FROM schema_migrations ORDER BY version')]
    runner.apply_schema_upgrades(c)
    assert [row[0] for row in before] == list(range(1, 25))
    assert before == [tuple(row) for row in c.execute('SELECT * FROM schema_migrations ORDER BY version')]
    assert rehearsal['rows'](c, columns) == original
    assert rehearsal['files_sha'](tmp_path) == files
    assert c.execute('SELECT COUNT(*) FROM ai_operations').fetchone()[0] == 0
    assert c.execute('PRAGMA foreign_key_check').fetchall() == []
    assert c.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'


def test_v24_registration_failure_rolls_back_and_retries(old_database, monkeypatch):
    c, _, _, _ = old_database
    upgrades = runner._load_upgrades()
    with monkeypatch.context() as earlier:
        earlier.setattr(runner, '_load_upgrades', lambda: upgrades[:-1])
        runner.apply_schema_upgrades(c)
    before = list(c.iterdump())
    c.execute("CREATE TRIGGER fail_v24 BEFORE INSERT ON schema_migrations WHEN NEW.version=24 "
              "BEGIN SELECT RAISE(ABORT,'v24 failure'); END")
    c.commit()
    with pytest.raises(runner.MigrationError):
        runner.apply_schema_upgrades(c)
    assert c.execute("SELECT 1 FROM sqlite_schema WHERE name='ai_operations'").fetchone() is None
    c.execute('DROP TRIGGER fail_v24')
    c.commit()
    assert list(c.iterdump()) == before
    runner.apply_schema_upgrades(c)
    assert c.execute('SELECT MAX(version) FROM schema_migrations').fetchone()[0] == 24


def test_v23_boundary_has_no_ai_tables_and_v24_preserves_its_ledger(old_database, monkeypatch):
    c, _, _, _ = old_database
    upgrades = runner._load_upgrades()
    assert [item.version for item in upgrades] == [21, 22, 23, 24]
    with monkeypatch.context() as previous:
        previous.setattr(runner, '_load_upgrades', lambda: upgrades[:3])
        runner.apply_schema_upgrades(c)
    assert not c.execute("SELECT 1 FROM sqlite_schema WHERE name IN ('ai_operations','ai_attempts')").fetchall()
    original = list(c.execute('SELECT * FROM schema_migrations ORDER BY version'))
    assert [row[0] for row in original] == list(range(1, 24))
    runner.apply_schema_upgrades(c)
    assert list(c.execute('SELECT * FROM schema_migrations WHERE version<=23 ORDER BY version')) == original
    assert {row[0] for row in c.execute("SELECT name FROM sqlite_schema WHERE name IN ('ai_operations','ai_attempts')")} == {'ai_operations', 'ai_attempts'}


@pytest.mark.parametrize('outcome,charged', [('failed', 4), ('not_sent', None)])
def test_retry_budget_rejection_releases_only_unsent_lease_and_keeps_history(storage, outcome, charged):
    first = claim(storage)
    number = reserve(storage, first)
    ledger.finish_attempt(storage[0], first, number, outcome=outcome, charged_units=charged)
    with storage[0]() as c:
        history = [tuple(row) for row in c.execute('SELECT * FROM ai_attempts')]
    retry = claim(storage, retry_failed=True)
    with pytest.raises(ledger.LedgerError, match='AI_BUDGET_EXCEEDED'):
        reserve(storage, retry, ledger.Budget('test', 0, 0, 6))
    with pytest.raises(ledger.LedgerError, match='AI_EXECUTION_STALE'):
        ledger.release_unsent_claim(storage[0], first)
    ledger.release_unsent_claim(storage[0], retry)
    next_lease = claim(storage, retry_failed=True)
    assert next_lease.token not in {first.token, retry.token}
    with storage[0]() as c:
        assert [tuple(row) for row in c.execute('SELECT * FROM ai_attempts')] == history
    assert reserve(storage, next_lease) == 2
    with pytest.raises(ledger.LedgerError, match='AI_ATTEMPT_EXISTS'):
        ledger.release_unsent_claim(storage[0], next_lease)
    ledger.finish_attempt(storage[0], next_lease, 2, outcome='unknown')
    with pytest.raises(ledger.LedgerError, match='AI_EXECUTION_STALE'):
        ledger.release_unsent_claim(storage[0], next_lease)
    with pytest.raises(ledger.LedgerError, match='AI_OPERATION_UNCERTAIN'):
        claim(storage, retry_failed=True)
