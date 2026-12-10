"""Internal RF-009/010 ownership and budget ledger. Never calls a Provider.

All identities, normalized input, budget policy and result pointers come from a
trusted authenticated host. Limits/prices are deliberately not configured here.
"""
from __future__ import annotations

from contextlib import contextmanager
from dataclasses import dataclass
import hashlib
import json
import re
import uuid

from ..migrations import _stamp


class LedgerError(ValueError):
    pass


@dataclass(frozen=True)
class Lease:
    owner_id: str
    operation_key: str
    token: str


@dataclass(frozen=True)
class Budget:
    bucket: str
    account_limit: int
    global_limit: int
    reserved_units: int


@dataclass(frozen=True)
class ResultPointer:
    kind: str
    id: str


def _json(value):
    try:
        return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
    except (TypeError, ValueError):
        raise LedgerError('AI_LEDGER_INPUT_INVALID') from None


def fingerprint(value):
    return hashlib.sha256(_json(value).encode('utf-8')).hexdigest()


def _text(value, maximum=200):
    if not isinstance(value, str) or not value.strip() or len(value) > maximum:
        raise LedgerError('AI_LEDGER_INPUT_INVALID')
    return value


def _units(value):
    if type(value) is not int or not 0 <= value <= 2**63 - 1:
        raise LedgerError('AI_LEDGER_BUDGET_INVALID')
    return value


@contextmanager
def _write(open_connection):
    with open_connection() as connection:
        if connection.in_transaction:
            raise LedgerError('AI_LEDGER_CONNECTION_BUSY')
        connection.execute('BEGIN IMMEDIATE')
        try:
            yield connection
            connection.commit()
        except BaseException:
            connection.rollback()
            raise


def claim(open_connection, *, owner_id, operation_key, purpose, normalized_input, retry_failed=False):
    """Return a new server-only lease, a success pointer, or pending/uncertain.

    normalized_input must include privacy/prompt/schema versions, normalized
    contents and model parameters. Store only its canonical digest, never text.
    A duplicate running call receives no execution token and cannot send again.
    """
    _text(owner_id)
    _text(purpose)
    if not isinstance(operation_key, str) or re.fullmatch(r'[A-Za-z0-9_-]{1,200}', operation_key) is None:
        raise LedgerError('AI_LEDGER_INPUT_INVALID')
    required = {'capability', 'schema_version', 'input', 'privacy_version', 'prompt_version', 'model_parameters'}
    if not isinstance(normalized_input, dict) or not required <= normalized_input.keys():
        raise LedgerError('AI_LEDGER_INPUT_INVALID')
    digest = fingerprint(normalized_input)
    with _write(open_connection) as c:
        row = c.execute('SELECT * FROM ai_operations WHERE owner_id=? AND operation_key=?',
                        (owner_id, operation_key)).fetchone()
        if row:
            if row['purpose'] != purpose or row['input_sha256'] != digest:
                raise LedgerError('AI_OPERATION_KEY_CONFLICT')
            if row['state'] == 'succeeded':
                return json.loads(row['success_receipt_json'])
            if row['state'] in {'running', 'uncertain'}:
                raise LedgerError('AI_OPERATION_' + row['state'].upper())
            if not retry_failed:
                raise LedgerError('AI_OPERATION_FAILED')
            if c.execute("SELECT 1 FROM ai_attempts WHERE owner_id=? AND operation_key=? "
                         "AND state IN ('reserved','in_flight','unknown')", (owner_id, operation_key)).fetchone():
                raise LedgerError('AI_OPERATION_UNCERTAIN')
            token = str(uuid.uuid4())
            c.execute("UPDATE ai_operations SET state='running',execution_token=?,updated_at=? "
                      "WHERE owner_id=? AND operation_key=? AND state='failed'",
                      (token, _stamp(), owner_id, operation_key))
        else:
            token, now = str(uuid.uuid4()), _stamp()
            c.execute('INSERT INTO ai_operations VALUES(?,?,?,?,?,?,?,?,?)',
                      (owner_id, operation_key, purpose, digest, 'running', token, None, now, now))
    return Lease(owner_id, operation_key, token)


def _owned(c, lease):
    row = c.execute('SELECT state,execution_token FROM ai_operations WHERE owner_id=? AND operation_key=?',
                    (lease.owner_id, lease.operation_key)).fetchone()
    if not row or row['state'] != 'running' or row['execution_token'] != lease.token:
        raise LedgerError('AI_EXECUTION_STALE')


def release_unsent_claim(open_connection, lease: Lease):
    """Release an unsent lease; terminal history does not own execution rights."""
    with _write(open_connection) as c:
        _owned(c, lease)
        if c.execute("SELECT 1 FROM ai_attempts WHERE owner_id=? AND operation_key=? "
                     "AND state IN ('reserved','in_flight','unknown')",
                     (lease.owner_id, lease.operation_key)).fetchone():
            raise LedgerError('AI_ATTEMPT_EXISTS')
        c.execute("UPDATE ai_operations SET state='failed',updated_at=? WHERE owner_id=? "
                  "AND operation_key=? AND execution_token=? AND state='running'",
                  (_stamp(), lease.owner_id, lease.operation_key, lease.token))


def reserve_attempt(open_connection, lease: Lease, *, provider_model, request, budget_reader):
    """Reserve and CAS to in_flight in one short transaction, then return.

    budget_reader(connection, owner, purpose, model) is a trusted configuration
    reader called under the write lock. The host sends once only after return.
    No client supplied quotas, SQLite-held network calls or implicit retries.
    """
    _text(provider_model)
    digest = fingerprint(request)
    with _write(open_connection) as c:
        _owned(c, lease)
        key = (lease.owner_id, lease.operation_key)
        if c.execute("SELECT 1 FROM ai_attempts WHERE owner_id=? AND operation_key=? "
                     "AND state IN ('reserved','in_flight','unknown')", key).fetchone():
            raise LedgerError('AI_ATTEMPT_PENDING')
        purpose = c.execute('SELECT purpose FROM ai_operations WHERE owner_id=? AND operation_key=?', key).fetchone()[0]
        policy = budget_reader(c, lease.owner_id, purpose, provider_model)
        if not isinstance(policy, Budget):
            raise LedgerError('AI_BUDGET_UNCONFIGURED')
        _text(policy.bucket)
        for number in (policy.account_limit, policy.global_limit, policy.reserved_units):
            _units(number)
        # Use Python sums to avoid SQLite SUM overflowing on a valid old ledger.
        rows = c.execute("SELECT owner_id,state,reserved_units,charged_units FROM ai_attempts "
                         "WHERE budget_bucket=? AND state<>'released'", (policy.bucket,)).fetchall()
        charged = lambda row: row['charged_units'] if row['state'] == 'settled' else row['reserved_units']
        total = sum(charged(row) for row in rows)
        account = sum(charged(row) for row in rows if row['owner_id'] == lease.owner_id)
        if total + policy.reserved_units > policy.global_limit or account + policy.reserved_units > policy.account_limit:
            raise LedgerError('AI_BUDGET_EXCEEDED')
        number = c.execute('SELECT COALESCE(MAX(attempt_no),0)+1 FROM ai_attempts WHERE owner_id=? AND operation_key=?', key).fetchone()[0]
        now = _stamp()
        c.execute('INSERT INTO ai_attempts VALUES(?,?,?,?,?,?,?,?,?,?,?)',
                  (*key, number, digest, provider_model, policy.bucket, policy.reserved_units, None, 'reserved', now, now))
        changed = c.execute("UPDATE ai_attempts SET state='in_flight' WHERE owner_id=? AND operation_key=? "
                            "AND attempt_no=? AND state='reserved'", (*key, number))
        if changed.rowcount != 1:
            raise LedgerError('AI_EXECUTION_STALE')
    return number


def finish_attempt(open_connection, lease: Lease, attempt_no: int, *, outcome, charged_units=None,
                   result: ResultPointer | None = None):
    """Settle success/failure, release only proven unsent, or retain unknown.

    A timeout, lost response or dead process is unknown unless the host can prove
    no billing. Unknown reservations cannot be reclaimed or automatically retried.
    Actual usage may exceed the reservation; it is recorded without truncation.
    """
    if type(attempt_no) is not int or attempt_no < 1 or outcome not in {'success', 'failed', 'not_sent', 'unknown'}:
        raise LedgerError('AI_LEDGER_INPUT_INVALID')
    if outcome in {'success', 'failed'}:
        _units(charged_units)
    elif charged_units is not None:
        raise LedgerError('AI_LEDGER_INPUT_INVALID')
    receipt = None
    if outcome == 'success':
        if not isinstance(result, ResultPointer):
            raise LedgerError('AI_LEDGER_INPUT_INVALID')
        receipt = _json({'kind': _text(result.kind), 'id': _text(result.id)})
    elif result is not None:
        raise LedgerError('AI_LEDGER_INPUT_INVALID')
    attempt_state = {'success': 'settled', 'failed': 'settled', 'not_sent': 'released', 'unknown': 'unknown'}[outcome]
    operation_state = {'success': 'succeeded', 'failed': 'failed', 'not_sent': 'failed', 'unknown': 'uncertain'}[outcome]
    with _write(open_connection) as c:
        _owned(c, lease)
        changed = c.execute("UPDATE ai_attempts SET state=?,charged_units=?,updated_at=? "
                            "WHERE owner_id=? AND operation_key=? AND attempt_no=? AND state='in_flight'",
                            (attempt_state, charged_units, _stamp(), lease.owner_id, lease.operation_key, attempt_no))
        if changed.rowcount != 1:
            raise LedgerError('AI_EXECUTION_STALE')
        changed = c.execute("UPDATE ai_operations SET state=?,success_receipt_json=?,updated_at=? "
                            "WHERE owner_id=? AND operation_key=? AND state='running' AND execution_token=?",
                            (operation_state, receipt, _stamp(), lease.owner_id, lease.operation_key, lease.token))
        if changed.rowcount != 1:
            raise LedgerError('AI_EXECUTION_STALE')
