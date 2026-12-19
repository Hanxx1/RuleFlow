"""Register the reviewed AI ledger as v24, after the contiguous v23 release."""
from pathlib import Path
import sqlite3

from ..migration_runner import Migration


def _statements():
    sql = Path(__file__).parents[1].joinpath('db_migrations/024_ai_ledger.sql').read_text(encoding='utf-8')
    statements, pending = [], ''
    for line in sql.splitlines(keepends=True):
        pending += line
        if sqlite3.complete_statement(pending):
            statements.append(pending)
            pending = ''
    if pending.strip():
        raise RuntimeError('incomplete AI ledger migration')
    return tuple(statements)


# Its only structural parent is users (v2); continuity is enforced by the runner.
MIGRATION = Migration(requires=(2,), statements=_statements())
