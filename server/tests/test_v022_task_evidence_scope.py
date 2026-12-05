"""Exercise the public runner on a populated legacy database, without touching user data."""
from contextlib import closing
from pathlib import Path
import runpy
import sqlite3

import pytest

from app import auth, bootstrap
from app.migration_runner import MigrationError, apply_schema_upgrades


@pytest.fixture
def old_database(tmp_path, monkeypatch):
    rehearsal = runpy.run_path(str(Path(__file__).resolve().parents[2] /
                                   "docs/development/shared-migration-review/rehearse.py"))
    monkeypatch.setattr(auth, "DB", tmp_path / "old.db")
    with monkeypatch.context() as legacy:
        legacy.setattr(bootstrap, "apply_schema_upgrades", lambda connection: None)
        bootstrap.database()
    with closing(rehearsal["db_open"](auth.DB)) as db:
        rehearsal["seed"](db, tmp_path)
        rehearsal["seed_schedule_and_knowledge"](db)
        columns = rehearsal["projection"](db)
        original = rehearsal["rows"](db, columns)
        yield db, rehearsal, columns, original


def test_preserves_legacy_records_and_receipt_scope(old_database, tmp_path):
    db, rehearsal, columns, original = old_database
    original_files = rehearsal["files_sha"](tmp_path)
    apply_schema_upgrades(db)
    apply_schema_upgrades(db)
    assert rehearsal["rows"](db, columns) == original
    assert db.execute("SELECT DISTINCT origin,content_revision FROM tasks").fetchall() == [
        ("legacy_unknown", 1)]
    rehearsal["new_tasks"](db)
    rehearsal["verify_failed_task_write"](db)
    assert rehearsal["files_sha"](tmp_path) == original_files
    assert db.execute("SELECT task_id FROM vault_task_links WHERE vault_item_id='v1' ORDER BY task_id").fetchall() == [("t1",), ("t2",)]
    insert = "INSERT INTO independent_task_create_receipts VALUES(?,?,?,?,?)"
    db.execute(insert, ("a", "key", "a"*64, "y", "now"))
    db.execute(insert, ("b", "key", "a"*64, "z", "now"))
    db.commit()
    with pytest.raises(sqlite3.IntegrityError), db:
        rehearsal["add"](db, "tasks", "retried", "a", None, "task", "todo", None, "[]", "now", "now", None, "user_input", 1)
        rehearsal["add"](db, "evidence", "retry-ref", "a", None, "user", "retry", None, None, "now", "retried", "user_input")
        db.execute(insert, ("a", "key", "a"*64, "retried", "now"))
    assert db.execute("SELECT id FROM tasks WHERE id='retried'").fetchone() is None
    assert db.execute("SELECT id FROM evidence WHERE id='retry-ref'").fetchone() is None
    for owner, key, target in [("a","key","x"), ("a","other","z"), ("a","case","t1")]:
        with pytest.raises(sqlite3.IntegrityError):
            db.execute(insert, (owner, key, "b"*64, target, "now"))
    db.execute("DELETE FROM task_edges WHERE id='ix'")
    db.execute("DELETE FROM tasks WHERE id='y'")
    assert db.execute("SELECT task_id FROM independent_task_create_receipts WHERE owner_id='a'").fetchone()==("y",)
    assert db.execute("PRAGMA foreign_key_check").fetchall()==[]


@pytest.mark.parametrize("failure", ["bad_scope","ledger"])
def test_failed_rebuild_rolls_back_and_retries(old_database, failure):
    db, rehearsal, columns, original = old_database
    if failure == "bad_scope":
        db.execute("UPDATE task_edges SET case_id='c2' WHERE case_id='c1'")
    else:
        db.execute("""CREATE TEMP TRIGGER deny22 BEFORE INSERT ON main.schema_migrations
                      WHEN NEW.version=22 BEGIN SELECT RAISE(ABORT,'injected'); END""")
    db.commit()
    with pytest.raises(MigrationError):
        apply_schema_upgrades(db)
    assert db.execute("PRAGMA foreign_keys").fetchone()==(1,)
    assert db.execute("SELECT max(version) FROM schema_migrations").fetchone()==(21,)
    assert not db.execute("SELECT name FROM sqlite_schema WHERE name='independent_task_create_receipts'").fetchall()
    if failure == "bad_scope":
        db.execute("UPDATE task_edges SET case_id='c1' WHERE case_id='c2'")
    else:
        db.execute("DROP TRIGGER temp.deny22")
    db.commit()
    assert rehearsal["rows"](db, columns)==original
    apply_schema_upgrades(db)
    assert rehearsal["rows"](db, columns)==original

def test_existing_vault_api_keeps_shared_original_for_independent_tasks():
    from helpers import account, client, head

    owner = account("vault22-owner@example.org")
    other = account("vault22-other@example.org")
    headers = head(owner)
    with auth.conn() as db:
        for task in ("first", "second"):
            db.execute("""INSERT INTO tasks(id,owner_id,title,status,evidence_ids_json,created_at,updated_at,origin)
                          VALUES(?,?,?,'todo','[]','now','now','user_input')""", (task, owner["user"]["id"], task))
    response = client.post("/api/v1/vault/items", headers=headers,
                           data={"consent":"true","task_ids":'["first","second"]'},
                           files={"file":("shared.txt",b"shared original","text/plain")})
    assert response.status_code == 200, response.text
    item = response.json()["data"]["id"]
    path = "/api/v1/vault/items/" + item
    assert client.patch(path, headers=headers, json={"name":"renamed.txt"}).status_code == 200
    for task in ("first","second"):
        listing = client.get("/api/v1/vault/items", headers=headers, params={"task_id":task})
        assert [(row["id"],row["name"]) for row in listing.json()["data"]] == [(item,"renamed.txt")]
    assert client.get(path+"/content",headers=headers).content == b"shared original"
    assert client.get(path+"/content",headers=head(other)).status_code == 404
