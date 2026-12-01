"""Apply the ordered SQLite migrations after legacy bootstrap."""
from __future__ import annotations

from contextlib import contextmanager
from dataclasses import asdict, dataclass
from functools import cache
import hashlib
from importlib import import_module
import json
from pkgutil import iter_modules
import re
import sqlite3

from . import schema_upgrades
from .migrations import _stamp


LEGACY_VERSIONS = tuple(range(1, 21))
FIRST_UPGRADE = LEGACY_VERSIONS[-1] + 1
MODULE_NAME = re.compile(r"v([0-9]{3,})_([a-z][a-z0-9_]*)")
READ_PRAGMAS = {
    "table_info", "table_xinfo", "foreign_key_list", "index_list", "index_info", "index_xinfo",
}


class MigrationError(RuntimeError):
    """The version ledger, migration definition or database failed validation."""


@dataclass(frozen=True)
class Migration:
    statements: tuple[str, ...]
    requires: tuple[int, ...] = ()
    rebuild: bool = False
    preflight: tuple[tuple[str, str], ...] = ()
    postflight: tuple[tuple[str, str], ...] = ()


@dataclass(frozen=True)
class _Upgrade:
    version: int
    name: str
    migration: Migration
    checksum: str


def _check_definition(migration: Migration, version: int) -> None:
    if (type(migration.requires) is not tuple
            or any(type(item) is not int or not 1 <= item < version for item in migration.requires)
            or len(set(migration.requires)) != len(migration.requires)):
        raise MigrationError(f"v{version} requires must contain distinct earlier versions")
    if type(migration.rebuild) is not bool:
        raise MigrationError(f"v{version} rebuild must be a boolean")
    if (type(migration.statements) is not tuple or not migration.statements
            or any(not isinstance(sql, str) or not sql.strip() for sql in migration.statements)):
        raise MigrationError(f"v{version} requires a non-empty tuple of SQL statements")
    for checks in (migration.preflight, migration.postflight):
        if type(checks) is not tuple or any(
            type(check) is not tuple or len(check) != 2
            or any(not isinstance(item, str) or not item.strip() for item in check)
            for check in checks
        ):
            raise MigrationError(f"v{version} checks must be (name, SQL) tuples")


@cache
def _load_upgrades() -> tuple[_Upgrade, ...]:
    modules = {}
    for item in iter_modules(schema_upgrades.__path__):
        match = MODULE_NAME.fullmatch(item.name)
        if item.ispkg or match is None:
            raise MigrationError(f"Invalid migration module: {item.name}")
        digits, name = match.groups()
        version = int(digits)
        if digits != f"{version:03d}" or version < FIRST_UPGRADE:
            raise MigrationError(f"Invalid migration version: {item.name}")
        if version in modules:
            raise MigrationError(f"Duplicate migration version v{version}")
        modules[version] = (item.name, name)

    upgrades = []
    for expected, (version, (module_name, name)) in enumerate(sorted(modules.items()), FIRST_UPGRADE):
        if version != expected:
            raise MigrationError(f"Missing migration v{expected} before v{version}")
        migration = getattr(import_module(f".{module_name}", schema_upgrades.__name__), "MIGRATION", None)
        if not isinstance(migration, Migration):
            raise MigrationError(f"{module_name} must declare MIGRATION")
        _check_definition(migration, version)
        source = json.dumps(
            [version, name, asdict(migration)], sort_keys=True, ensure_ascii=False, separators=(",", ":")
        )
        checksum = hashlib.sha256(source.encode("utf-8")).hexdigest()
        upgrades.append(_Upgrade(version, name, migration, checksum))
    return tuple(upgrades)


def _applied_upgrades(connection: sqlite3.Connection, upgrades: tuple[_Upgrade, ...]) -> int:
    try:
        rows = connection.execute("SELECT version,name,checksum FROM main.schema_migrations ORDER BY version").fetchall()
    except sqlite3.Error as exc:
        raise MigrationError("Cannot read schema_migrations") from exc
    if tuple(row[0] for row in rows[:len(LEGACY_VERSIONS)]) != LEGACY_VERSIONS:
        raise MigrationError("Legacy migrations v1–v20 must complete before schema upgrades")
    applied = rows[len(LEGACY_VERSIONS):]
    for index, (version, name, checksum) in enumerate(applied):
        expected = FIRST_UPGRADE + index
        if version != expected:
            raise MigrationError(f"Missing applied migration v{expected} before v{version}")
        if index >= len(upgrades):
            raise MigrationError(f"Unknown applied migration v{version}")
        if name != upgrades[index].name or checksum != upgrades[index].checksum:
            raise MigrationError(f"Migration name or checksum mismatch for v{version}")
    return len(applied)


@contextmanager
def _migration_sql(connection: sqlite3.Connection, *, read_only: bool = False):
    def authorize(action, first, second, _database, _source):
        if action == sqlite3.SQLITE_PRAGMA:
            if first.lower() in READ_PRAGMAS:
                return sqlite3.SQLITE_OK
            return sqlite3.SQLITE_DENY
        if read_only:
            allowed = (sqlite3.SQLITE_SELECT, sqlite3.SQLITE_READ, sqlite3.SQLITE_FUNCTION, sqlite3.SQLITE_RECURSIVE)
            return sqlite3.SQLITE_OK if action in allowed else sqlite3.SQLITE_DENY
        if action in (sqlite3.SQLITE_TRANSACTION, sqlite3.SQLITE_SAVEPOINT, sqlite3.SQLITE_ATTACH, sqlite3.SQLITE_DETACH):
            return sqlite3.SQLITE_DENY
        if action in (sqlite3.SQLITE_INSERT, sqlite3.SQLITE_UPDATE, sqlite3.SQLITE_DELETE, sqlite3.SQLITE_DROP_TABLE):
            if first.lower() == "schema_migrations":
                return sqlite3.SQLITE_DENY
        if action in (sqlite3.SQLITE_CREATE_TEMP_TABLE, sqlite3.SQLITE_CREATE_TEMP_VIEW):
            if first.lower() == "schema_migrations":
                return sqlite3.SQLITE_DENY
        if action == sqlite3.SQLITE_ALTER_TABLE and second.lower() == "schema_migrations":
            return sqlite3.SQLITE_DENY
        return sqlite3.SQLITE_OK

    connection.set_authorizer(authorize)
    try:
        yield
    finally:
        connection.set_authorizer(None)


def _run_checks(connection: sqlite3.Connection, checks: tuple[tuple[str, str], ...], version: int) -> None:
    if checks:
        with _migration_sql(connection, read_only=True):
            for name, sql in checks:
                if connection.execute(sql).fetchone() is not None:
                    raise MigrationError(f"v{version} check failed: {name}")


def _set_foreign_keys(connection: sqlite3.Connection, enabled: bool) -> None:
    connection.execute("PRAGMA foreign_keys=ON" if enabled else "PRAGMA foreign_keys=OFF")
    if connection.execute("PRAGMA foreign_keys").fetchone()[0] != int(enabled):
        raise MigrationError("Could not set SQLite foreign_keys mode")


def _apply_upgrade(connection: sqlite3.Connection, upgrades: tuple[_Upgrade, ...], index: int) -> None:
    upgrade = upgrades[index]
    version, migration = upgrade.version, upgrade.migration
    try:
        if migration.rebuild:
            _set_foreign_keys(connection, False)
        connection.execute("BEGIN IMMEDIATE")
        applied = _applied_upgrades(connection, upgrades)
        if applied <= index:
            if applied != index or any(required >= FIRST_UPGRADE + applied for required in migration.requires):
                raise MigrationError(f"Unmet dependencies for v{version}")
            _run_checks(connection, migration.preflight, version)
            with _migration_sql(connection):
                for statement in migration.statements:
                    connection.execute(statement)
            _run_checks(connection, migration.postflight, version)
            if connection.execute("PRAGMA foreign_key_check").fetchone() is not None:
                raise MigrationError(f"v{version} foreign_key_check failed")
            if [row[0] for row in connection.execute("PRAGMA integrity_check")] != ["ok"]:
                raise MigrationError(f"v{version} integrity_check failed")
            connection.execute(
                "INSERT INTO main.schema_migrations(version,name,checksum,applied_at) VALUES(?,?,?,?)",
                (version, upgrade.name, upgrade.checksum, _stamp()),
            )
        connection.commit()
    except BaseException:
        connection.rollback()
        raise
    finally:
        if migration.rebuild:
            _set_foreign_keys(connection, True)


def apply_schema_upgrades(connection: sqlite3.Connection) -> None:
    """Run v21+ on an idle, dedicated bootstrap connection with foreign keys on."""
    if connection.in_transaction:
        raise MigrationError("Schema upgrades require an idle connection")
    if connection.execute("PRAGMA foreign_keys").fetchone()[0] != 1:
        raise MigrationError("Schema upgrades require foreign_keys=ON at entry")
    upgrades = _load_upgrades()
    for index in range(_applied_upgrades(connection, upgrades), len(upgrades)):
        try:
            _apply_upgrade(connection, upgrades, index)
        except sqlite3.Error as exc:
            raise MigrationError(f"SQLite migration v{upgrades[index].version} failed: {exc}") from exc
