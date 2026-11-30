"""Exercise the public routes over a real loopback TCP socket with synthetic accounts."""
import socket
from datetime import datetime, timedelta, timezone
from threading import Thread
from time import monotonic, sleep

import httpx
import pytest
import uvicorn

from helpers import account, client, confirm_import, head


@pytest.fixture
def live_api(monkeypatch):
    from app.main import app
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        listener.listen()
        port = listener.getsockname()[1]
        server = uvicorn.Server(uvicorn.Config(app, lifespan="off", log_level="error"))
        thread = Thread(target=server.run, kwargs={"sockets": [listener]}, daemon=True)
        thread.start()
        try:
            deadline = monotonic() + 8
            while not server.started:
                assert thread.is_alive() and monotonic() < deadline
                sleep(.02)
            with httpx.Client(base_url=f"http://127.0.0.1:{port}", trust_env=False) as real:
                monkeypatch.setattr(client, "target", real)
                yield
        finally:
            server.should_exit = True
            thread.join(8)
            assert not thread.is_alive()


def make_task(user):
    case = client.post("/api/v1/imports/text", headers=head(user),
                       json={"text": "请填写申请表。", "consent": True}).json()["data"]["case_id"]
    confirm_import(user, case)
    tasks = client.get(f"/api/v1/cases/{case}/plan", headers=head(user)).json()["data"]["ordered_tasks"]
    assert len(tasks) == 1
    task = tasks[0]["id"]
    response = client.put(f"/api/v1/tasks/{task}/planning", headers=head(user),
                          json={"duration_minutes": 30})
    assert response.status_code == 200, response.text
    return task


def test_real_http_candidate_counts_and_chosen_commit(live_api):
    user = account("candidate-http@example.com")
    other = account("candidate-other@example.com")
    first, second = make_task(user), make_task(user)
    start = (datetime.now(timezone.utc) + timedelta(days=2)).replace(hour=8, minute=0, second=0, microsecond=0)
    path = "/api/v1/schedule/candidates"

    def payload(ids, minutes):
        return dict(task_ids=ids, window_start=start.isoformat(),
                    window_end=(start+timedelta(minutes=minutes)).isoformat(), timezone="UTC")

    def solve(ids, minutes):
        response = client.post(path, headers=head(user), json=payload(ids, minutes))
        assert response.status_code == 200, response.text
        return response.json()["data"]

    for ids in ([first], [first, second]):
        result = solve(ids, 180)
        plans = result["candidates"]
        assert len(plans) >= 2
        signatures = [tuple((s["task_id"], s["starts_at"]) for s in p["suggestions"]) for p in plans]
        assert len(set(signatures)) == len(plans)
        assert [p["metrics"]["cost"] for p in plans] == sorted(p["metrics"]["cost"] for p in plans)
        for plan in plans:
            assert {s["task_id"] for s in plan["suggestions"]} == set(ids)
            assert all(s["evidence_ids"] for s in plan["suggestions"])
        again = solve(ids, 180)["candidates"]
        assert [p["suggestions"] for p in again] == [p["suggestions"] for p in plans]
        print("selected",len(ids),"candidates",len(plans),"costs",[p["metrics"]["cost"] for p in plans])

    assert len(solve([first], 30)["candidates"]) == 1
    no_solution = solve([first], 15)
    assert no_solution["candidates"] == []
    assert no_solution["unscheduled"][0]["reason"] == "no_available_slot"
    assert no_solution["unscheduled"][0]["evidence_ids"]
    partial = solve([first, second], 30)["candidates"][0]
    assert partial["metrics"]["scheduled_tasks"] == 1 and len(partial["unscheduled"]) == 1
    assert client.post(path, headers=head(other), json=payload([first], 180)).status_code == 404
    assert client.post(path, headers=head(user), json=payload([], 180)).status_code == 422
    assert client.get("/api/v1/schedule", headers=head(user)).json()["data"] == []
    def commit(plan, owner):
        return client.post("/api/v1/schedule/drafts/"+plan["draft_id"]+"/commit",
                           headers=head(owner), json={"consent": True})
    chosen = plans[-1]
    assert commit(chosen, other).status_code == 404
    assert commit(chosen, user).json()["data"]["saved_count"] == 2
    assert commit(chosen, user).json()["data"]["idempotent"]
    assert commit(plans[0], user).status_code == 409
    saved = client.get("/api/v1/schedule", headers=head(user)).json()["data"]
    assert sorted((s["task_id"],s["starts_at"]) for s in saved) == sorted(
        (s["task_id"],s["starts_at"]) for s in chosen["suggestions"])
