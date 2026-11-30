import pytest
from schedule_clock import freeze_schedule_clock


@pytest.fixture(autouse=True)
def historical_schedule_clock(monkeypatch):
    freeze_schedule_clock(monkeypatch, '2026-10-20T07:59:00+08:00')


from helpers import client, account, head, confirm_import


def setup_case(email):
    a = account(email)
    case_id = client.post('/api/v1/imports/text', headers=head(a), json={'text':'请填写申请表。请上传作品。','consent':True}).json()['data']['case_id']
    review = client.get('/api/v1/cases/'+case_id+'/reviews', headers=head(a)).json()['data']
    assert client.post('/api/v1/cases/'+case_id+'/confirm', headers=head(a), json={'revision':review['revision'],'action_ids':[item['id'] for item in review['candidate']['actions']],'no_deadline':True,'consent':True}).status_code == 200
    return a, case_id


def draft(a, case_id):
    response = client.post('/api/v1/schedule/drafts', headers=head(a), json={'case_id':case_id,'window_start':'2026-10-20T08:00:00+08:00','window_end':'2026-10-22T21:00:00+08:00'})
    assert response.status_code == 200, response.text
    return response.json()['data']


def test_draft_owner_consent_atomic_commit_and_idempotence():
    a, case_id = setup_case('draft-owner@example.com')
    b = account('draft-other@example.com')
    result = draft(a, case_id)
    assert len(result['suggestions']) == 2
    url = '/api/v1/schedule/drafts/'+result['draft_id']+'/commit'
    assert client.post(url, headers=head(b), json={'consent':True}).status_code == 404
    assert client.post(url, headers=head(a), json={}).status_code == 422
    assert client.get('/api/v1/schedule', headers=head(a)).json()['data'] == []
    assert client.post(url, headers=head(a), json={'consent':True}).json()['data']['saved_count'] == 2
    assert client.post(url, headers=head(a), json={'consent':True}).json()['data']['idempotent']
    assert len(client.get('/api/v1/schedule', headers=head(a)).json()['data']) == 2


def test_changed_occupancy_invalidates_whole_draft():
    a, case_id = setup_case('draft-stale@example.com')
    result = draft(a, case_id)
    assert client.post('/api/v1/schedule/items', headers=head(a), json={'title':'课程','kind':'course','starts_at':'2026-10-20T08:00:00+08:00','ends_at':'2026-10-20T09:00:00+08:00'}).status_code == 200
    response = client.post('/api/v1/schedule/drafts/'+result['draft_id']+'/commit', headers=head(a), json={'consent':True})
    assert response.status_code == 409 and response.json()['detail']['code'] == 'DRAFT_STALE'
    assert len(client.get('/api/v1/schedule', headers=head(a)).json()['data']) == 1
    assert draft(a, case_id)['suggestions'][0]['starts_at'] == '2026-10-20T01:00:00Z'


def test_changed_confirmation_invalidates_draft():
    a, case_id = setup_case('draft-review@example.com')
    result = draft(a, case_id)
    client.patch('/api/v1/cases/'+case_id, headers=head(a), json={'deadline':'2026-10-21'})
    assert client.post('/api/v1/schedule/drafts/'+result['draft_id']+'/commit', headers=head(a), json={'consent':True}).status_code == 409
    assert client.get('/api/v1/schedule', headers=head(a)).json()['data'] == []


@pytest.mark.parametrize("endpoint", ["preview", "drafts", "candidates"])
def test_empty_and_omitted_task_selection_contract(endpoint):
    user, case_id = setup_case("empty-selection@example.com")
    url = "/api/v1/schedule/" + endpoint
    other_case = client.post("/api/v1/imports/text", headers=head(user),
                             json={"text":"请填写申请表。","consent":True}).json()["data"]["case_id"]
    confirm_import(user, other_case)
    for scope in ({}, {"case_id": case_id}):
        for selection in ({}, {"task_ids": []}):
            response = client.post(url, headers=head(user), json={**scope, **selection})
            if endpoint == "candidates":
                assert response.status_code == 422
                assert response.json()["detail"][0]["loc"][-1] == "task_ids"
            else:
                assert response.status_code == 200
                items = response.json()["data"]["suggestions"]
                assert len(items) == (2 if scope else 3)
                assert {item["case_id"] for item in items} == ({case_id} if scope else {case_id, other_case})
    assert client.get("/api/v1/schedule", headers=head(user)).json()["data"] == []


def test_edit_freeze_unlock_and_commit_only_latest_version():
    a, case = setup_case('edit@example.com')
    other = account('edit-other@example.com')
    original = draft(a, case)
    first, second = original['suggestions']
    base = '/api/v1/schedule/drafts/'
    parent = base + original['draft_id']
    edit = dict(task_id=second['task_id'], segment_index=1, revision=1,
                starts_at='2026-10-20T10:00:00+08:00', fixed=True)
    def revise(url, payload, user=a):
        return client.post(url+'/revisions', headers=head(user), json=payload)
    def commit(url, **fields):
        return client.post(url+'/commit', headers=head(a), json={'consent':True, **fields})
    assert revise(parent, edit, other).status_code == 404
    assert revise(parent, {**edit,'starts_at':first['starts_at']}).status_code == 409
    assert revise(parent, {**edit,'starts_at':'2026-10-21T03:00:00+08:00'}).status_code == 422
    response = revise(parent, edit)
    assert response.status_code == 200, response.text
    updated = response.json()['data']
    child = base + updated['draft_id']
    assert updated['candidate_id'] == original['draft_id'] and updated['revision'] == 2
    assert updated['suggestions'][0] == first
    assert updated['suggestions'][1]['fixed'] and updated['suggestions'][1]['starts_at']=='2026-10-20T02:00:00Z'
    assert revise(parent, edit).status_code == commit(parent).status_code == 409
    assert commit(child, revision=1).status_code == commit(child).status_code == 409
    assert revise(child, {**edit,'revision':2,'starts_at':second['starts_at'],'fixed':False}).status_code == 409
    unlocked = revise(child, {**edit,'revision':2,'fixed':False}).json()['data']
    assert not unlocked['suggestions'][1]['fixed']
    assert client.get('/api/v1/schedule',headers=head(a)).json()['data'] == []
    latest = base + unlocked['draft_id']
    assert commit(latest,revision=3).json()['data']['saved_count'] == 2
    assert commit(latest,revision=3).json()['data']['idempotent']
    assert revise(latest, {**edit,'revision':3}).status_code == 409


def test_legacy_segment_edit_preserves_calendar_and_buffer_constraints():
    import json
    from app.auth import conn
    user, case = setup_case('legacy-segment@example.com')
    headers = head(user)
    result = client.post('/api/v1/schedule/drafts', headers=headers, json={
        'case_id':case, 'window_start':'2026-10-20T08:00:00+08:00',
        'window_end':'2026-10-22T21:00:00+08:00','preferences':{'buffer_minutes':30},
        'calendar_consent':True,'calendar_revision':4,'calendar_blocks':[{
            'id':'course','starts_at':'2026-10-20T13:00:00+08:00',
            'ends_at':'2026-10-20T14:00:00+08:00','evidence_ids':['block:client:course']
        }]
    }).json()
    plan = result['data']
    parent = plan['draft_id']
    with conn() as c:
        payload = json.loads(c.execute('SELECT result_json FROM schedule_drafts WHERE id=?',(parent,)).fetchone()[0])
        del payload['revision'], payload['candidate_id']
        c.execute('UPDATE schedule_drafts SET result_json=? WHERE id=?',(json.dumps(payload),parent))
    endpoint = '/api/v1/schedule/drafts/'+parent+'/revisions'
    item = plan['suggestions'][-1]
    edit = dict(task_id=item['task_id'],segment_index=1,revision=1,fixed=False,
                calendar_revision=4,starts_at='2026-10-20T14:00:00+08:00')
    def call(**changes):
        return client.post(endpoint,headers=headers,json={**edit,**changes})
    assert call(calendar_revision=3).json()['detail']['code'] == 'CALENDAR_STALE'
    assert call().json()['detail']['code'] == 'SLOT_CONFLICT'
    updated = call(starts_at='2026-10-20T14:30:00+08:00').json()['data']
    assert updated['candidate_id'] == parent and updated['revision'] == 2
    assert updated['calendar_blocks'] == plan['calendar_blocks']
    assert client.get('/api/v1/schedule',headers=headers).json()['data'] == []
