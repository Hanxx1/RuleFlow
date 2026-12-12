"""RF-043: explicit independent tasks through the real scheduling routes."""
import json

import pytest

from app.auth import conn
from helpers import account, client, head
from schedule_clock import freeze_schedule_clock
from test_schedule_drafts import setup_case

BASE = "/api/v1/schedule"


@pytest.fixture(autouse=True)
def clock(monkeypatch):
    freeze_schedule_clock(monkeypatch, "2026-10-20T07:59:00+08:00")


def create_task(headers, key="independent"):
    response = client.post("/api/v1/tasks", headers=headers, json={
        "title": key, "operation_id": key, "consent": True, "duration_minutes": 30,
    })
    assert response.status_code == 200, response.text
    return response.json()["data"]["id"]


def post(headers, path, body):
    response = client.post(BASE + path, headers=headers, json=body)
    assert response.status_code == 200, response.text
    return response.json()["data"]


def test_independent_preview_candidates_revise_recalculate_commit_and_edit():
    headers = head(account("independent-schedule@example.org"))
    task = create_task(headers)
    body = {"task_ids": [task]}
    assert post(headers, "/preview", {})["suggestions"] == []
    for path in ("/preview", "/drafts"):
        suggestion, = post(headers, path, body)["suggestions"]
        assert suggestion["case_id"] is None and suggestion["task_id"] == task
        assert suggestion["evidence_ids"]
    plan = post(headers, "/candidates", body)["candidates"][0]
    item, = plan["suggestions"]
    edited = post(headers, f"/drafts/{plan['draft_id']}/revisions", {
        "revision": 1, "task_id": task, "segment_index": 1,
        "starts_at": item["starts_at"], "fixed": True,
    })
    revised = post(headers, f"/drafts/{edited['draft_id']}/recalculate", {"revision": 2})
    assert revised["suggestions"][0]["fixed"]
    assert client.get(BASE, headers=headers).json()["data"] == []
    url = f"/drafts/{revised['draft_id']}/commit"
    confirm = {"revision": 3, "consent": True}
    assert post(headers, url, confirm)["saved_count"] == 1
    assert post(headers, url, confirm)["idempotent"]
    saved, = client.get(BASE, headers=headers).json()["data"]
    assert saved["task_id"] == task and saved["case_id"] is None
    update = client.patch(BASE + "/items/" + saved["id"], headers=headers, json={"title": "changed"})
    assert update.status_code == 200 and update.json()["data"]["case_id"] is None


def test_mixed_scope_keeps_case_review_and_owner_checks():
    user, case_id = setup_case("mixed-owner@example.org")
    headers = head(user)
    other = head(account("other-owner@example.org"))
    task = create_task(headers)
    case_tasks = client.get(f"/api/v1/cases/{case_id}/plan", headers=headers).json()["data"]["ordered_tasks"]
    ids = [task, *(row["id"] for row in case_tasks)]
    # Equal deadlines and scores exercise the nullable Case tie-break.
    with conn() as db:
        db.execute("UPDATE tasks SET deadline=NULL WHERE case_id=?", (case_id,))
    preview = post(headers, "/preview", {"task_ids": ids})
    assert {row["task_id"] for row in preview["suggestions"]} == set(ids)
    body = {"task_ids": ids}
    plans = post(headers, "/candidates", body)["candidates"]
    assert {row["task_id"]: row["case_id"] for row in plans[0]["suggestions"]} == {
        **{row["id"]: case_id for row in case_tasks}, task: None,
    }
    assert client.post(BASE + "/preview", headers=other, json={"task_ids": [task]}).status_code == 404
    assert client.post(BASE + "/preview", headers=headers, json={**body, "case_id": case_id}).status_code == 422
    with conn() as db:
        db.execute("UPDATE case_reviews SET status='needs_confirmation' WHERE case_id=?", (case_id,))
    rejected = client.post(BASE + "/candidates", headers=headers, json=body)
    assert rejected.status_code == 409 and rejected.json()["detail"]["code"] == "REVIEW_REQUIRED"


def test_independent_planning_evidence_and_atomic_recheck():
    headers = head(account("task-evidence@example.org"))
    task = create_task(headers)
    other = create_task(headers, "other")
    url = f"/api/v1/tasks/{task}/planning"
    settings = {"duration_minutes": 90, "splittable": True, "max_chunk_minutes": 60}
    saved = client.put(url, headers=headers, json=settings)
    assert saved.status_code == 200, saved.text
    ref, = saved.json()["data"]["evidence_ids"]
    plan = post(headers, "/drafts", {"task_ids": [task, other]})
    segments = [item for item in plan["suggestions"] if item["task_id"] == task]
    assert len(segments) == 2 and all(ref in item["evidence_ids"] for item in segments)
    with conn() as db:
        row = db.execute("SELECT task_id,case_id FROM evidence WHERE id=?", (ref,)).fetchone()
        assert tuple(row) == (task, None)
        foreign = db.execute("SELECT id FROM evidence WHERE task_id=?", (other,)).fetchone()[0]
        # The task snapshot is unchanged, but the linked evidence is no longer usable.
        db.execute("UPDATE evidence SET text='' WHERE id=?", (ref,))
    rejected = client.post(BASE + f"/drafts/{plan['draft_id']}/commit", headers=headers, json={"consent": True})
    assert rejected.status_code == 409 and rejected.json()["detail"]["code"] == "EVIDENCE_NEEDS_REVIEW"
    assert client.get(BASE, headers=headers).json()["data"] == []
    for refs in (json.dumps([foreign]), json.dumps([ref]), "[]", "null", "broken"):
        with conn() as db:
            db.execute("UPDATE tasks SET evidence_ids_json=? WHERE id=?", (refs, task))
        response = client.post(BASE + "/preview", headers=headers, json={"task_ids": [task]})
        assert response.status_code == 409 and response.json()["detail"]["code"] == "EVIDENCE_NEEDS_REVIEW"



def test_manual_task_item_keeps_scope_and_deadline_checks():
    user, case_id = setup_case("manual-schedule@example.org")
    headers = head(user)
    task = create_task(headers)
    with conn() as db:
        db.execute("UPDATE tasks SET deadline='2026-10-21' WHERE id=?", (task,))
    body = {"title": "test", "kind": "task", "task_id": task,
            "starts_at": "2026-10-21T23:00:00+08:00", "ends_at": "2026-10-21T23:30:00+08:00"}
    assert client.post(BASE + "/items", headers=headers, json={**body, "case_id": case_id}).status_code == 422
    saved = post(headers, "/items", body)
    assert saved["case_id"] is None
    path = BASE + "/items/" + saved["id"]
    late = client.patch(path, headers=headers, json={"ends_at": "2026-10-22T00:30:00+08:00"})
    assert late.status_code == 409
    assert client.patch(path, headers=headers, json={"title": "edit"}).json()["data"]["case_id"] is None
    assert client.put(f"/api/v1/tasks/{task}/planning", headers=headers,
                      json={"duration_minutes": 90}).status_code == 409
