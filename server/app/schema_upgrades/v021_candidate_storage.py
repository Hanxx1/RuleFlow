"""Register the reviewed candidate payload with the shared migration runner."""
from ..db_migrations.v021_candidate_storage import STATEMENTS
from ..migration_runner import Migration

MIGRATION = Migration(requires=(20,), statements=STATEMENTS)
