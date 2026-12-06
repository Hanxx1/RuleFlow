"""RF-039 create and retry against the registered v22 schema."""
import json
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest

from app import auth
from app.bootstrap import database
from helpers import account, client, head

PATH = "/api/v1/tasks"
PAYLOAD = {"title": "整理实验报告", "consent": True, "operation_id": "create-report"}


def create(headers, **changes):
    return client.post(PATH, headers=headers, json={**PAYLOAD, **changes})


def counts():
    with auth.conn() as db:
        return (db.execute("SELECT count(*) FROM tasks WHERE case_id IS NULL").fetchone()[0],
                db.execute("SELECT count(*) FROM evidence WHERE task_id IS NOT NULL").fetchone()[0],
                db.execute("SELECT count(*) FROM independent_task_create_receipts").fetchone()[0])


def test_create_replay_then_read_linked_original():
    owner = account("task-a@example.org")
    headers = head(owner)
    other = head(account("task-b@example.org"))
    first = create(headers, deadline="2026-12-09T08:00:00+08:00", duration_minutes=30)
    assert first.status_code == 200
    receipt = first.json()["data"]
    replay = create(headers, deadline="2026-12-09T00:00:00Z", duration_minutes=30)
    assert replay.json()["data"] == receipt
    assert counts() == (1, 1, 1)
    with auth.conn() as db:
        task = db.execute("SELECT * FROM tasks WHERE id=?", (receipt["id"],)).fetchone()
        assert (task["owner_id"], task["case_id"], task["origin"], task["status"], task["content_revision"]) == (
            owner["user"]["id"], None, "user_input", "todo", 1)
        assert (task["title"], task["deadline"], task["duration_minutes"]) == (PAYLOAD["title"], "2026-12-09T00:00:00Z", 30)
        ref, = json.loads(task["evidence_ids_json"])
        evidence = db.execute("SELECT * FROM evidence WHERE id=?", (ref,)).fetchone()
        assert (evidence["owner_id"], evidence["task_id"], evidence["case_id"], evidence["source_kind"]) == (
            task["owner_id"], task["id"], None, "user_input")
        assert evidence["text"].splitlines() == ["任务标题：整理实验报告", "截止：2026-12-09T08:00:00+08:00", "预计耗时：30 分钟"]

    uploaded = client.post("/api/v1/vault/items", headers=headers, data={"consent": "true"},
                           files={"file": ("example.txt", b"example original", "text/plain")})
    assert uploaded.status_code == 200
    listing = f"{PATH}/{receipt['id']}/vault/items"
    link = listing + "/" + uploaded.json()["data"]["id"]
    assert client.put(link, headers=headers).status_code == 200
    item, = client.get(listing, headers=headers).json()["data"]
    assert client.get(item["content_url"], headers=headers).content == b"example original"
    assert client.get(item["content_url"], headers=other).status_code == 404
    assert create(headers, title="另一标题").status_code == 409
    assert create(other).json()["data"]["id"] != receipt["id"]
    assert counts() == (2, 2, 2)


def test_validation_and_consent_leave_no_rows():
    headers = head(account("input@example.org"))
    assert create({}).status_code == 401
    for invalid in ({"consent": False}, {"consent": "yes"}, {"operation_id": " "}, {"title": " "},
                    {"deadline": "明天"}, {"duration_minutes": -1}, {"case_id": "case"},
                    {"origin": "review_confirmed"}, {"owner_id": "other"}, {"evidence_ids": ["outside"]}):
        assert create(headers, **invalid).status_code == 422
    assert counts() == (0, 0, 0)


def test_deleted_task_keeps_the_original_operation_reserved():
    headers = head(account("deleted@example.org"))
    task_id = create(headers).json()["data"]["id"]
    with auth.conn() as db:
        evidence = db.execute("SELECT text FROM evidence WHERE task_id=?", (task_id,)).fetchone()[0]
        assert evidence == "任务标题：整理实验报告"
        db.execute("DELETE FROM evidence WHERE task_id=?", (task_id,))
        db.execute("DELETE FROM tasks WHERE id=?", (task_id,))
    retry = create(headers)
    assert retry.status_code == 409 and retry.json()["detail"]["code"] == "TASK_DELETED"
    assert counts() == (0, 0, 1)


def test_receipt_failure_rolls_back_task_and_evidence():
    headers = head(account("rollback@example.org"))
    with auth.conn() as db:
        db.execute("""CREATE TEMP TRIGGER fail_receipt BEFORE INSERT ON independent_task_create_receipts
                      BEGIN SELECT RAISE(ABORT,'test receipt failure'); END""")
    with pytest.raises(sqlite3.IntegrityError, match="test receipt failure"):
        create(headers)
    assert counts() == (0, 0, 0)
    with auth.conn() as db:
        db.execute("DROP TRIGGER fail_receipt")
    assert create(headers).status_code == 200
    assert counts() == (1, 1, 1)


def test_concurrent_http_requests_share_one_receipt(tmp_path, monkeypatch):
    # File-backed SQLite gives each request its own connection and real write lock.
    monkeypatch.setattr(auth, "DB", tmp_path / "concurrent.db")
    database()
    headers = head(account("concurrent@example.org"))
    start = Barrier(2)

    def submit(_):
        start.wait(timeout=10)
        response = create(headers)
        assert response.status_code == 200
        return response.json()["data"]

    with ThreadPoolExecutor(max_workers=2) as pool:
        a, b = pool.map(submit, range(2))
    assert a == b
    assert counts() == (1, 1, 1)


@pytest.mark.parametrize("endpoint", ["preview", "drafts"])
def test_default_schedule_keeps_case_tasks_after_independent_create(endpoint):
    from test_schedule_drafts import setup_case

    user, case_id = setup_case("mixed-schedule@example.org")
    headers = head(user)
    base = "/api/v1/cases/" + case_id
    plan = client.get(base + "/plan", headers=headers).json()["data"]["ordered_tasks"]
    case_ids = {task["id"] for task in plan}
    assert case_ids
    independent = create(headers)
    assert independent.status_code == 200
    path = f"/api/v1/schedule/{endpoint}"
    response = client.post(path, headers=headers, json={})
    assert response.status_code == 200, response.text
    result = response.json()["data"]
    assert {item["task_id"] for item in result["suggestions"]} == case_ids
    assert independent.json()["data"]["id"] not in {item["task_id"] for item in result["unscheduled"]}
    if endpoint == "drafts":
        assert result["state"] == "pending"

    with auth.conn() as db:
        db.execute("UPDATE case_reviews SET status='needs_confirmation' WHERE case_id=? AND owner_id=?",
                   (case_id, user["user"]["id"]))
    gated = client.post(path, headers=headers, json={})
    assert gated.status_code == 409 and gated.json()["detail"]["code"] == "REVIEW_REQUIRED"


def test_create_openapi_describes_wire_responses():
    spec = client.get("/openapi.json").json()
    schemas = spec["components"]["schemas"]
    responses = spec["paths"][PATH]["post"]["responses"]

    def model(schema):
        return schemas[schema["$ref"].split("/")[-1]]

    def schema_for(status):
        return responses[status]["content"]["application/json"]["schema"]

    envelope = model(schema_for("200"))
    assert set(envelope["required"]) == {"data", "request_id", "meta"}
    receipt = model(envelope["properties"]["data"])
    assert set(receipt["required"]) == {"id", "operation_id"}
    assert all(receipt["properties"][key]["type"] == "string" for key in receipt["required"])
    assert model(schema_for("401"))["properties"]["detail"]["type"] == "string"
    conflict = model(model(schema_for("409"))["properties"]["detail"])
    assert set(conflict["properties"]["code"]["enum"]) == {"TASK_DELETED", "OPERATION_CONFLICT"}
    assert set(conflict["required"]) == {"code", "message"}
    details = [model(option)["properties"]["detail"] for option in schema_for("422")["anyOf"]]
    assert {detail["type"] for detail in details} == {"string", "array"}
