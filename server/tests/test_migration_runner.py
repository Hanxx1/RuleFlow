from contextlib import closing
from importlib import invalidate_caches
import sqlite3
import sys

import pytest

from app import auth, bootstrap, migration_runner as runner, schema_upgrades
from app.migration_runner import Migration, MigrationError, apply_schema_upgrades


@pytest.fixture
def modules(tmp_path, monkeypatch):
    path = tmp_path / "modules"
    path.mkdir()
    monkeypatch.setattr(schema_upgrades, "__path__", [str(path)])
    runner._load_upgrades.cache_clear()
    installed = set()

    def add(name, migration):
        qualified = f"{schema_upgrades.__name__}.{name}"
        installed.add(qualified)
        sys.modules.pop(qualified, None)
        (path / f"{name}.py").write_text(
            f"from app.migration_runner import Migration\nMIGRATION = {migration!r}\n",
            encoding="utf-8",
        )
        invalidate_caches()
        runner._load_upgrades.cache_clear()

    yield add
    for qualified in installed:
        sys.modules.pop(qualified, None)
    runner._load_upgrades.cache_clear()


@pytest.fixture(autouse=True)
def isolated_application(monkeypatch, modules):
    """Seed v20 with the empty test module directory before installing runner probes."""
    monkeypatch.setattr(auth, "DB", ":memory:")
    monkeypatch.setattr(auth, "_memory_connection", None)
    bootstrap.database()
    with closing(auth.conn()):
        yield


@pytest.fixture
def db(tmp_path):
    with closing(sqlite3.connect(tmp_path / "v20.sqlite")) as connection:
        auth.conn().backup(connection)
        connection.execute("PRAGMA foreign_keys=ON")
        yield connection


def versions(connection):
    return [row[0] for row in connection.execute("SELECT version FROM schema_migrations ORDER BY version")]


def table_exists(connection, name):
    return connection.execute(
        "SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?", (name,)
    ).fetchone() is not None


CREATE_MARKER = Migration(statements=("CREATE TABLE marker(id INTEGER PRIMARY KEY)",))


def test_bootstrap_runs_after_legacy_and_leaves_auth_only_initialization_alone(tmp_path, monkeypatch, modules):
    modules("v021_bootstrap_probe", CREATE_MARKER)
    monkeypatch.setattr(auth, "DB", tmp_path / "fresh.sqlite")
    auth.init()
    with closing(auth.conn()) as connection:
        assert versions(connection) == [1, 2]
        assert not table_exists(connection, "marker")

    bootstrap.database()
    with closing(auth.conn()) as connection:
        assert versions(connection) == list(range(1, 22))
        original = connection.execute("SELECT * FROM schema_migrations ORDER BY version").fetchall()
        assert table_exists(connection, "marker")

    bootstrap.database()
    with closing(auth.conn()) as connection:
        assert connection.execute("SELECT * FROM schema_migrations ORDER BY version").fetchall() == original


def test_bootstrap_reuses_in_memory_connection(modules):
    modules("v021_memory_probe", CREATE_MARKER)
    existing = auth.conn()
    bootstrap.database()
    assert auth.conn() is existing
    assert table_exists(existing, "marker")
    assert versions(existing)[-1] == 21


def test_bootstrap_advances_v18_before_running_new_modules(tmp_path, monkeypatch, modules):
    path = tmp_path / "v18.sqlite"
    with closing(sqlite3.connect(path)) as connection:
        auth.conn().backup(connection)
        # v19 and v20 only added these tables and their ledger entries.
        connection.executescript("""
            DROP TABLE schedule_draft_successors;
            DROP TABLE schedule_item_completions;
            DELETE FROM schema_migrations WHERE version IN (19,20);
            INSERT INTO users(id,email,password_hash,created_at)
            VALUES('original','synthetic@example.invalid','fixture', 'now');
        """)
        baseline = connection.execute("SELECT * FROM schema_migrations ORDER BY version").fetchall()
        assert versions(connection) == list(range(1, 19))
    monkeypatch.setattr(auth, "DB", path)
    modules("v021_after_old_schema", Migration(
        statements=CREATE_MARKER.statements,
        requires=(19, 20),
        preflight=(
            ("old tables exist", """
                SELECT 1 WHERE (SELECT count(*) FROM sqlite_schema WHERE type='table'
                    AND name IN ('schedule_draft_successors','schedule_item_completions')) <> 2
            """),
        ),
    ))

    bootstrap.database()

    with closing(sqlite3.connect(path)) as connection:
        assert versions(connection) == list(range(1, 22))
        assert connection.execute("SELECT * FROM schema_migrations ORDER BY version").fetchall()[:18] == baseline
        assert connection.execute("SELECT id,email FROM users").fetchall() == [
            ("original", "synthetic@example.invalid"),
        ]


def test_registers_two_upgrades_and_keeps_v20_ledger(db, modules):
    baseline = db.execute("SELECT * FROM schema_migrations ORDER BY version").fetchall()
    modules("v022_add_marker", Migration(
        requires=(20, 21),
        statements=("INSERT INTO marker VALUES(1)",),
        postflight=(("marker is present", "SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM marker WHERE id=1)"),),
    ))
    modules("v021_init_marker", CREATE_MARKER)

    apply_schema_upgrades(db)
    apply_schema_upgrades(db)

    rows = db.execute("SELECT * FROM schema_migrations ORDER BY version").fetchall()
    assert rows[:20] == baseline
    assert [(row[0], row[1]) for row in rows[20:]] == [(21, "init_marker"), (22, "add_marker")]
    assert all(len(row[2]) == 64 and row[3] for row in rows[20:])
    assert db.execute("SELECT * FROM marker").fetchall() == [(1,)]


@pytest.mark.parametrize(
    "names, error",
    [
        (("v020_invalid",), "Invalid migration version"),
        (("unversioned",), "Invalid migration module"),
        (("v021_first", "v021_second"), "Duplicate migration version v21"),
        (("v021_first", "v023_gap"), "Missing migration v22"),
    ],
)
def test_rejects_invalid_module_numbering_before_writing(db, modules, names, error):
    for name in names:
        modules(name, CREATE_MARKER)
    with pytest.raises(MigrationError, match=error):
        apply_schema_upgrades(db)
    assert versions(db)[-1] == 20
    assert not table_exists(db, "marker")


def test_rejects_future_dependency_before_writing(db, modules):
    modules("v021_first", CREATE_MARKER)
    modules("v022_forward", Migration(statements=("SELECT 1",), requires=(23,)))
    with pytest.raises(MigrationError, match="v22 requires"):
        apply_schema_upgrades(db)
    assert not table_exists(db, "marker")


@pytest.mark.parametrize(
    "change, error",
    [
        ("DELETE FROM schema_migrations WHERE version=18", "Legacy migrations"),
        ("INSERT INTO schema_migrations VALUES(22,'gap','bad','now')", "Missing applied migration v21"),
        ("INSERT INTO schema_migrations VALUES(21,'future','bad','now')", "Unknown applied migration v21"),
    ],
)
def test_rejects_unknown_or_incomplete_database_versions(db, change, error):
    with db:
        db.execute(change)
    with pytest.raises(MigrationError, match=error):
        apply_schema_upgrades(db)


@pytest.mark.parametrize("change", ["sql", "metadata", "name"])
def test_rejects_changes_to_an_applied_migration(db, modules, change):
    modules("v021_original", CREATE_MARKER)
    apply_schema_upgrades(db)
    if change == "sql":
        modules("v021_original", Migration(statements=("CREATE TABLE marker(id TEXT PRIMARY KEY)",)))
    elif change == "metadata":
        modules("v021_original", Migration(statements=CREATE_MARKER.statements, requires=(20,)))
    else:
        with db:
            db.execute("UPDATE schema_migrations SET name='changed' WHERE version=21")
    with pytest.raises(MigrationError, match="name or checksum mismatch for v21"):
        apply_schema_upgrades(db)


@pytest.mark.parametrize("statement", [
    "COMMIT", "SAVEPOINT s", "PRAGMA foreign_keys=OFF",
    "CREATE TEMP TABLE schema_migrations(version INTEGER)",
])
def test_migration_cannot_change_runner_owned_state(db, modules, statement):
    modules("v021_forbidden", Migration(statements=(*CREATE_MARKER.statements, statement)))
    with pytest.raises(MigrationError, match="v21 failed"):
        apply_schema_upgrades(db)
    assert not table_exists(db, "marker")
    assert versions(db)[-1] == 20
    assert db.execute("PRAGMA foreign_keys").fetchone() == (1,)


def test_rejects_active_outer_transaction_without_rolling_it_back(db, modules):
    modules("v021_busy", CREATE_MARKER)
    db.execute("BEGIN")
    with pytest.raises(MigrationError, match="idle connection"):
        apply_schema_upgrades(db)
    assert db.in_transaction
    db.rollback()


def test_recording_failure_rolls_back_schema_and_earlier_upgrade_remains(db, modules):
    modules("v021_first", CREATE_MARKER)
    modules("v022_second", Migration(statements=("CREATE TABLE letter(value TEXT)",), requires=(21,)))
    db.execute("""
        CREATE TRIGGER reject_version BEFORE INSERT ON schema_migrations
        WHEN NEW.version=22 BEGIN SELECT RAISE(ABORT,'fixture fault'); END
    """)
    with pytest.raises(MigrationError, match="v22 failed"):
        apply_schema_upgrades(db)
    assert table_exists(db, "marker")
    assert not table_exists(db, "letter")
    assert versions(db)[-1] == 21
    db.execute("DROP TRIGGER reject_version")
    apply_schema_upgrades(db)
    assert table_exists(db, "letter")
    assert versions(db)[-1] == 22


@pytest.mark.parametrize("check_stage", ["preflight", "postflight"])
def test_check_failure_prevents_changes(db, modules, check_stage):
    checks = {check_stage: (("zero rows required", "SELECT 1"),)}
    modules("v021_check", Migration(statements=CREATE_MARKER.statements, **checks))
    with pytest.raises(MigrationError, match="check failed: zero rows required"):
        apply_schema_upgrades(db)
    assert not table_exists(db, "marker")
    assert versions(db)[-1] == 20


@pytest.mark.parametrize("invalid_child", [False, True])
def test_rebuild_preserves_inbound_fk_and_recovers_fk_mode(db, modules, invalid_child):
    db.executescript("""
        CREATE TABLE parent(id INTEGER PRIMARY KEY);
        CREATE TABLE child(id INTEGER REFERENCES parent(id) ON DELETE CASCADE);
        INSERT INTO parent VALUES(1);
        INSERT INTO child VALUES(1);
    """)
    upgrade = (
        "CREATE TABLE next_parent(id INTEGER PRIMARY KEY, note TEXT)",
        "INSERT INTO next_parent(id) SELECT id FROM parent",
        "DROP TABLE parent",
        "ALTER TABLE next_parent RENAME TO parent",
    )
    modules("v021_rebuild_fixture", Migration(
        statements=(*upgrade, "INSERT INTO child VALUES(9)") if invalid_child else upgrade,
        rebuild=True,
        preflight=(("parent column exists",
                    "SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM pragma_table_info('parent') WHERE name='id')"),),
    ))
    if invalid_child:
        with pytest.raises(MigrationError, match="foreign_key_check failed"):
            apply_schema_upgrades(db)
        assert db.execute("SELECT * FROM parent").fetchall() == [(1,)]
        assert versions(db)[-1] == 20
    else:
        apply_schema_upgrades(db)
        assert db.execute("SELECT * FROM parent").fetchall() == [(1, None)]
        assert versions(db)[-1] == 21
    assert db.execute("SELECT * FROM child").fetchall() == [(1,)]
    assert db.execute("PRAGMA foreign_key_list(child)").fetchone()[2] == "parent"
    assert db.execute("PRAGMA foreign_keys").fetchone() == (1,)
    assert not db.in_transaction
    with pytest.raises(sqlite3.IntegrityError):
        with db:
            db.execute("INSERT INTO child VALUES(9)")
