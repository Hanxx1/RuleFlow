"""Register candidate confirmation as v23; retain the reviewed SQL payload.

The payload's v024 filename is its original review identity, not the published
version. The shared runner owns the v23 checksum, transaction and ledger.
"""
from ..db_migrations.v024_confirmation_mapping import STATEMENTS
from ..migration_runner import Migration

MIGRATION = Migration(requires=(21, 22), statements=STATEMENTS)
