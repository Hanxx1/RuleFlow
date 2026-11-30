from contextlib import closing
import getpass
import re
import secrets
import sqlite3
import sys
import warnings

import pytest

from app import auth, create_test_account as cli
from app.settings import resolve_settings
from helpers import client, head


@pytest.fixture
def database(tmp_path, monkeypatch):
    path = tmp_path / "integration.sqlite"
    with closing(sqlite3.connect(path)) as connection:
        auth._memory_connection.backup(connection)
    monkeypatch.setattr(auth, "DB", path)
    configure(monkeypatch, path, tmp_path / "demo.sqlite")
    monkeypatch.setenv("APP_ENV", "production")
    return path


def configure(monkeypatch, path, demo_path, *, demo=False):
    monkeypatch.setattr(auth, "SETTINGS", resolve_settings({
        "DATABASE_PATH": str(path),
        "DEMO_DATABASE_PATH": str(demo_path),
        "DEMO_MODE": str(demo),
    }))


def query(path, sql, args=()):
    with closing(sqlite3.connect(path)) as connection:
        return connection.execute(sql, args).fetchall()


def seed_account(path, email, password, *, deleted=False, verified=False):
    with closing(sqlite3.connect(path)) as connection, connection:
        uid = auth.insert_user(connection, auth.Register(email=email, password=password), verified=verified)
        if deleted:
            connection.execute("UPDATE users SET deleted_at=? WHERE id=?", (auth.now(), uid))


def terminal(monkeypatch):
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        monkeypatch.setattr(stream, "isatty", lambda: True)


def run_cli(monkeypatch, email, password, *, repeated=None, confirmation="CREATE"):
    terminal(monkeypatch)
    answers = iter((email, confirmation))
    passwords = iter((password, password if repeated is None else repeated))
    monkeypatch.setattr("builtins.input", lambda _: next(answers))
    monkeypatch.setattr(getpass, "getpass", lambda _: next(passwords))
    return cli.main([])


def login(email, password):
    response = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert response.status_code == 200
    return response.json()["data"]


def assert_absent(output, *secrets_to_check):
    if any(secret in output.out or secret in output.err for secret in secrets_to_check):
        pytest.fail("CLI output contained a credential")


def test_new_accounts_use_argon2id_and_normal_sessions_with_owner_isolation(database, monkeypatch, capsys):
    first_email, second_email = "first@example.com", "second@example.com"
    first_password, second_password = secrets.token_urlsafe(20), secrets.token_urlsafe(20)
    schema_before = query(database, "SELECT * FROM schema_migrations ORDER BY version")
    assert run_cli(monkeypatch, first_email, first_password) == 0
    assert run_cli(monkeypatch, second_email, second_password) == 0
    output = capsys.readouterr()
    assert repr(str(database.resolve())) in output.out
    assert "real" in output.out and "production" in output.out
    assert query(database, "SELECT * FROM schema_migrations ORDER BY version") == schema_before
    assert query(database, "SELECT count(*) FROM verification_tokens") == [(0,)]
    assert query(database, "SELECT count(*) FROM sessions") == [(0,)]
    (user_id, stored_hash, verified_at), = query(
        database, "SELECT id,password_hash,verified_at FROM users WHERE email=?", (first_email,)
    )
    assert re.fullmatch(r"[0-9a-f]{32}", user_id) and verified_at
    if not stored_hash.startswith("$argon2id$") or not auth.ph.verify(stored_hash, first_password):
        pytest.fail("Expected a valid Argon2id hash")

    first, second = login(first_email, first_password), login(second_email, second_password)
    assert first["user"]["id"] == user_id
    assert first["user"]["id"] != second["user"]["id"]
    assert_absent(output, first_password, second_password, first["access_token"], first["refresh_token"])
    assert client.get("/api/v1/auth/sessions", headers=head(first)).status_code == 200
    created = client.post("/api/v1/cases", headers=head(first), json={"title": "Synthetic owner test"})
    assert created.status_code == 200
    path = "/api/v1/cases/" + created.json()["data"]["id"]
    assert client.get(path, headers=head(first)).status_code == 200
    assert client.get(path, headers=head(second)).status_code == 404


@pytest.mark.parametrize("state,expected_status", [("verified", 200), ("unverified", 403), ("deleted", 401)])
def test_existing_account_is_unchanged(database, monkeypatch, state, expected_status):
    email = "existing@example.com"
    password = secrets.token_urlsafe(20)
    if state == "unverified":
        registration = client.post("/api/v1/auth/register", json={"email": email, "password": password})
        assert registration.status_code == 200
        if registration.json()["data"]["development_verification_token"] is not None:
            pytest.fail("Production registration exposed an email verification token")
    else:
        seed_account(database, email, password, deleted=state == "deleted", verified=True)
    before = query(database, "SELECT * FROM users")
    assert run_cli(monkeypatch, "Existing@example.com", secrets.token_urlsafe(20)) == 2
    if query(database, "SELECT * FROM users") != before:
        pytest.fail("Existing account changed")
    denied = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert denied.status_code == expected_status


def test_conflicting_insert_between_prompt_and_write_keeps_first_account(database, monkeypatch):
    terminal(monkeypatch)
    email = "competing@example.com"
    first_password = secrets.token_urlsafe(20)
    competing_password = secrets.token_urlsafe(20)

    def answer(prompt):
        if prompt.startswith("新账户邮箱"):
            return email
        seed_account(database, email, first_password)
        return "CREATE"

    monkeypatch.setattr("builtins.input", answer)
    monkeypatch.setattr(getpass, "getpass", lambda _: competing_password)
    assert cli.main([]) == 2
    (stored_hash, verified_at), = query(database, "SELECT password_hash,verified_at FROM users")
    if not auth.ph.verify(stored_hash, first_password) or verified_at is not None:
        pytest.fail("Competing insert overwrote the original account")


@pytest.mark.parametrize("problem", ["email", "password", "mismatch", "confirmation"])
def test_bad_input_makes_no_changes(database, monkeypatch, capsys, problem):
    password = "short" if problem == "password" else secrets.token_urlsafe(20)
    repeated = secrets.token_urlsafe(20) if problem == "mismatch" else password
    assert run_cli(
        monkeypatch, "bad-email" if problem == "email" else "synthetic@example.com", password,
        repeated=repeated, confirmation="no" if problem == "confirmation" else "CREATE",
    ) == 2
    assert query(database, "SELECT count(*) FROM users") == [(0,)]
    assert_absent(capsys.readouterr(), password, repeated)


@pytest.mark.parametrize("problem", ["demo_mode", "demo_path", "demo_rows", "memory", "missing", "empty"])
def test_wrong_database_target_is_refused_before_prompt(database, tmp_path, monkeypatch, problem):
    target = database
    demo_path = tmp_path / "demo.sqlite"
    if problem == "demo_path":
        demo_path = target
    elif problem == "demo_rows":
        with closing(sqlite3.connect(target)) as connection, connection:
            connection.execute("INSERT INTO demo_seed_state VALUES(?,?,?)", ("synthetic", "test", auth.now()))
    elif problem == "memory":
        target = ":memory:"
    elif problem in {"missing", "empty"}:
        target = tmp_path / "wrong.sqlite"
        if problem == "empty":
            target.touch()
    configure(monkeypatch, target, demo_path, demo=problem == "demo_mode")
    terminal(monkeypatch)
    monkeypatch.setattr("builtins.input", lambda _: pytest.fail("Unsafe target reached prompt"))
    assert cli.main([]) == 2
    assert query(database, "SELECT count(*) FROM users") == [(0,)]
    if problem == "missing":
        assert not target.exists()
    if problem == "empty":
        assert target.stat().st_size == 0


def test_terminal_and_password_echo_fallback_are_refused(database, monkeypatch, capsys):
    monkeypatch.setattr(sys.stdin, "isatty", lambda: False)
    monkeypatch.setattr("builtins.input", lambda _: pytest.fail("Noninteractive prompt"))
    assert cli.main([]) == 2
    unexpected_arg = secrets.token_urlsafe(20)
    assert cli.main([unexpected_arg]) == 2
    terminal(monkeypatch)
    monkeypatch.setattr("builtins.input", lambda _: "synthetic@example.com")

    def unsafe_prompt(_):
        warnings.warn("Echo fallback", getpass.GetPassWarning)
        pytest.fail("Echo fallback was allowed")

    monkeypatch.setattr(getpass, "getpass", unsafe_prompt)
    assert cli.main([]) == 2
    assert_absent(capsys.readouterr(), unexpected_arg)
    assert query(database, "SELECT count(*) FROM users") == [(0,)]
