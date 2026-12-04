"""RF-016 v24 payload only. The shared runner owns locks and ledger writes.

No bootstrap registration, commit, executescript or migration ledger mutation.
The SQL is the confirmed v24 payload; CHECKSUM uses its UTF-8 LF-normalized text
so Git's Windows checkout line endings cannot change the registered digest.
"""
import hashlib
from pathlib import Path
import sqlite3

VERSION = 24
NAME = 'confirmation_mapping'
SQL = Path(__file__).with_name('024_confirmation_mapping.sql').read_text(encoding='utf-8')
CHECKSUM = hashlib.sha256(SQL.encode('utf-8')).hexdigest()


def _statements() -> tuple[str, ...]:
    statements = []
    pending = ''
    for line in SQL.splitlines(keepends=True):
        pending += line
        if sqlite3.complete_statement(pending):
            statements.append(pending)
            pending = ''
    if pending.strip():
        raise RuntimeError('incomplete confirmation migration payload')
    return tuple(statements)


STATEMENTS = _statements()


def apply(connection: sqlite3.Connection) -> None:
    """Apply once inside the runner's existing FK-on write transaction."""
    if not connection.in_transaction or connection.execute('PRAGMA foreign_keys').fetchone()[0] != 1:
        raise RuntimeError('candidate migration requires an active FK-on transaction')
    for statement in STATEMENTS:
        connection.execute(statement)
