import json
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest

from app import auth
from app.bootstrap import database
from app.services.schedule_drafts import snapshot
from helpers import account, client, head
from test_schedule_drafts import setup_case


def new_task(headers):
    response = client.post("/api/v1/tasks", headers=headers, json={
        "title": "初稿", "operation_id": "create", "consent": True,
        "duration_minutes": 30, "deadline": "2026-12-10T08:00:00+08:00",
    })
    assert response.status_code == 200
    return response.json()["data"]["id"]


def edit(task, headers, revision=1, **changes):
    return client.patch(f"/api/v1/tasks/{task}/content", headers=headers,
                        json={"expected_revision": revision, "consent": True, **changes})


def stored(task):
    with auth.conn() as db:
        row = dict(db.execute("SELECT * FROM tasks WHERE id=?", (task,)).fetchone())
        refs = [dict(r) for r in db.execute("SELECT * FROM evidence WHERE task_id=? ORDER BY rowid", (task,))]
        return row, refs


def test_versions_nulls_and_immutable_evidence():
    a = account("edit-history@example.org")
    headers = head(a)
    task = new_task(headers)
    url = f"/api/v1/tasks/{task}/content"
    first = client.get(url, headers=headers).json()["data"]
    assert first["content_revision"] == 1
    before, history = stored(task)
    with auth.conn() as db:
        draft_state = snapshot(db, a["user"]["id"])
    same = edit(task, headers, deadline="2026-12-10T00:00:00Z")
    assert same.json()["data"] == first
    assert stored(task) == (before, history)
    result = edit(task, headers, title=" 修订稿 ", deadline=None)
    assert result.status_code == 200
    second = result.json()["data"]
    assert (second["title"], second["deadline"], second["duration_minutes"], second["content_revision"]) == (
        "修订稿", None, 30, 2)
    assert client.get(url, headers=headers).json()["data"] == second
    current, versions = stored(task)
    assert versions[0] == history[0] and len(versions) == 2
    assert second["evidence_ids"] == [versions[1]["id"]] == json.loads(current["evidence_ids_json"])
    assert (versions[1]["owner_id"], versions[1]["task_id"], versions[1]["source_kind"]) == (
        a["user"]["id"], task, "user_input")
    assert versions[1]["text"] == "任务标题：修订稿\n预计耗时：30 分钟"
    assert current["status"] == before["status"] and current["created_at"] == before["created_at"]
    with auth.conn() as db:
        assert snapshot(db, a["user"]["id"]) != draft_state
    stale = edit(task, headers, title="晚到")
    assert stale.status_code == 409 and stale.json()["detail"]["current_revision"] == 2
    assert stored(task) == (current, versions)
    assert edit(task, headers, revision=2, duration_minutes=None).json()["data"]["duration_minutes"] is None


def test_access_and_legacy_status():
    a, case = setup_case("edit-boundary@example.org")
    headers = head(a)
    other = head(account("edit-other@example.org"))
    task = new_task(headers)
    before = stored(task)
    assert client.get(f"/api/v1/tasks/{task}/content", headers=other).status_code == 404
    assert edit(task, other, title="越权").status_code == 404
    assert edit(task, {}, title="未登录").status_code == 401
    for invalid in ({"status": "done"}, {"consent": False, "title": "x"}, {"title": None},
                    {"duration_minutes": True}, {"deadline": "not a date"}, {"evidence_ids": []},
                    {"expected_revision": 0, "title": "x"}, {}):
        assert edit(task, headers, **invalid).status_code == 422
    assert stored(task) == before
    case_task = client.get(f"/api/v1/cases/{case}/plan", headers=headers).json()["data"]["ordered_tasks"][0]["id"]
    assert edit(case_task, headers, title="越界").status_code == 404
    status = client.patch(f"/api/v1/tasks/{case_task}", headers=headers, json={"status": "done"})
    assert status.status_code == 200 and status.json()["data"]["status"] == "done"
    assert stored(case_task)[0]["content_revision"] == 1


def test_scheduled_constraints_and_atomic_rollback():
    a = account("edit-schedule@example.org")
    headers = head(a)
    task = new_task(headers)
    with auth.conn() as db:
        db.execute("""INSERT INTO schedule_items(id,owner_id,task_id,title,kind,starts_at,ends_at,created_at,updated_at)
                      VALUES('slot',?,?,'原安排','task','2026-12-09T00:00:00Z','2026-12-09T00:30:00Z','t','t')""",
                   (a["user"]["id"], task))
        slot = tuple(db.execute("SELECT * FROM schedule_items WHERE id='slot'").fetchone())
    before = stored(task)
    for changes in ({"deadline": None}, {"title": "新标题", "duration_minutes": 40}):
        conflict = edit(task, headers, **changes)
        assert conflict.status_code == 409 and conflict.json()["detail"]["schedule_item_ids"] == ["slot"]
        assert stored(task) == before
    with auth.conn() as db:
        db.execute("""CREATE TEMP TRIGGER abort_edit BEFORE UPDATE ON tasks BEGIN
                      SELECT RAISE(ABORT, 'edit rollback'); END""")
    with pytest.raises(sqlite3.IntegrityError, match="edit rollback"):
        edit(task, headers, title="失败")
    assert stored(task) == before
    with auth.conn() as db:
        db.execute("DROP TRIGGER abort_edit")
    assert edit(task, headers, title="成功", duration_minutes=30).status_code == 200
    with auth.conn() as db:
        assert tuple(db.execute("SELECT * FROM schedule_items WHERE id='slot'").fetchone()) == slot


def test_concurrent_same_revision(tmp_path, monkeypatch):
    monkeypatch.setattr(auth, "DB", tmp_path / "edits.db")
    database()
    headers = head(account("edit-race@example.org"))
    task = new_task(headers)
    start = Barrier(2)

    def submit(title):
        start.wait(timeout=10)
        return edit(task, headers, title=title)

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(submit, ["甲", "乙"]))
    assert sorted(r.status_code for r in results) == [200, 409]
    winner = next(r.json()["data"] for r in results if r.status_code == 200)
    row, history = stored(task)
    assert (row["title"], row["content_revision"], len(history)) == (winner["title"], 2, 2)


def test_unrelated_evidence_is_preserved_and_out_of_scope_reference_refused():
    owner = account("edit-refs@example.org")
    headers = head(owner)
    task = new_task(headers)
    foreign_task = new_task(head(account("edit-foreign@example.org")))
    old, _ = stored(task)
    foreign, _ = stored(foreign_task)
    first_ref, = json.loads(old["evidence_ids_json"])
    foreign_ref, = json.loads(foreign["evidence_ids_json"])
    with auth.conn() as db:
        db.execute("""INSERT INTO evidence(id,owner_id,task_id,source_name,source_kind,text,created_at)
                      VALUES('planning-ref',?,?,'用户排程偏好','user_input','偏好','t')""",
                   (owner["user"]["id"], task))
        db.execute("UPDATE tasks SET evidence_ids_json=? WHERE id=?",
                   (json.dumps([first_ref, "planning-ref", foreign_ref]), task))
    broken = stored(task)
    for response in (client.get(f"/api/v1/tasks/{task}/content", headers=headers),
                     edit(task, headers, title="受阻")):
        assert response.status_code == 409 and response.json()["detail"]["code"] == "EVIDENCE_NEEDS_REVIEW"
        assert foreign_ref not in response.text
    assert stored(task) == broken
    with auth.conn() as db:
        db.execute("UPDATE tasks SET evidence_ids_json=? WHERE id=?", (json.dumps([first_ref, "planning-ref"]), task))
    updated = edit(task, headers, title="更新").json()["data"]
    new_ref, planning_ref = updated["evidence_ids"]
    assert new_ref != first_ref and planning_ref == "planning-ref"


def test_content_openapi_describes_errors_by_method():
    spec = client.get("/openapi.json").json()
    schemas = spec["components"]["schemas"]
    operations = spec["paths"]["/api/v1/tasks/{task_id}/content"]

    def resolve(ref):
        return schemas[ref["$ref"].rsplit("/", 1)[1]]

    def response_schema(method, status):
        return operations[method]["responses"][status]["content"]["application/json"]["schema"]

    for method in ("get", "patch"):
        for status in ("401", "404"):
            error = resolve(response_schema(method, status))
            assert error["required"] == ["detail"]
            assert error["properties"]["detail"]["type"] == "string"

    read_conflict = resolve(response_schema("get", "409"))
    edit_conflict = resolve(response_schema("patch", "409"))
    assert read_conflict["required"] == edit_conflict["required"] == ["detail"]
    evidence = resolve(read_conflict["properties"]["detail"])
    assert evidence["properties"]["code"]["const"] == "EVIDENCE_NEEDS_REVIEW"
    detail = edit_conflict["properties"]["detail"]
    assert detail["discriminator"]["propertyName"] == "code"
    variants = [resolve(option) for option in detail["oneOf"]]
    by_code = {variant["properties"]["code"]["const"]: variant for variant in variants}
    assert set(by_code) == {"EVIDENCE_NEEDS_REVIEW", "REVISION_CONFLICT", "TASK_SCHEDULE_CONFLICT"}
    assert by_code["EVIDENCE_NEEDS_REVIEW"] == evidence
    for variant in variants:
        assert variant["properties"]["message"]["type"] == "string"
    assert set(evidence["required"]) == {"code", "message"}
    revision = by_code["REVISION_CONFLICT"]
    assert set(revision["required"]) == {"code", "message", "current_revision"}
    assert revision["properties"]["current_revision"]["type"] == "integer"
    schedule = by_code["TASK_SCHEDULE_CONFLICT"]
    assert set(schedule["required"]) == {"code", "message", "schedule_item_ids"}
    ids = schedule["properties"]["schedule_item_ids"]
    assert ids["type"] == "array" and ids["items"]["type"] == "string"

    validation = resolve(response_schema("get", "422"))
    assert validation == schemas["HTTPValidationError"]
    options = response_schema("patch", "422")["anyOf"]
    assert {option["$ref"] for option in options} == {
        "#/components/schemas/TaskRequestError", "#/components/schemas/HTTPValidationError",
    }
    assert validation["properties"]["detail"]["type"] == "array"
