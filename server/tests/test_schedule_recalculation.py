from helpers import account, client, head
from schedule_clock import freeze_schedule_clock
from test_schedule_drafts import setup_case


def test_recalculate_partial_split_with_persisted_work_and_middle_pin(monkeypatch):
    freeze_schedule_clock(monkeypatch, '2026-10-20T07:50:00+08:00')
    owner, case = setup_case('recalculate@example.com')
    headers = head(owner)
    tasks = client.get(f'/api/v1/cases/{case}/plan', headers=headers).json()['data']['ordered_tasks']
    before, after = [task['id'] for task in tasks]
    def post(path, body):
        response = client.post('/api/v1/' + path, headers=headers, json=body)
        assert response.status_code == 200, response.text
        return response.json()['data']
    def endpoint(plan, action):
        return 'schedule/drafts/' + plan['draft_id'] + '/' + action
    def revise(plan, part, start, fixed):
        return post(endpoint(plan, 'revisions'), dict(revision=plan['revision'], calendar_revision=5,
                    task_id=part['task_id'], segment_index=part['segment_index'], starts_at=start, fixed=fixed))
    assert client.put(f'/api/v1/tasks/{before}/planning', headers=headers, json={
        'duration_minutes':120,'splittable':True,'max_chunk_minutes':30}).status_code == 200
    post('cases/'+case+'/edges', {'before_task_id':before,'after_task_id':after})
    post('schedule/items', dict(title='既有片段',kind='task',task_id=before,
         starts_at='2026-10-20T08:00:00+08:00',ends_at='2026-10-20T08:30:00+08:00'))
    plan = post('schedule/drafts', dict(case_id=case,calendar_revision=5,
        window_start='2026-10-20T08:00:00+08:00',window_end='2026-10-20T18:00:00+08:00'))
    first, middle, last, successor = plan['suggestions']
    plan = revise(plan, successor, '2026-10-20T16:00:00+08:00', False)
    plan = revise(plan, last, '2026-10-20T15:00:00+08:00', False)
    plan = revise(plan, middle, '2026-10-20T12:00:00+08:00', True)
    fixed = plan['suggestions'][1].copy()
    url = '/api/v1/' + endpoint(plan, 'recalculate')
    body = {'revision':plan['revision'], 'calendar_revision':5}
    assert client.post(url, headers=head(account('other-recalc@example.com')), json=body).status_code == 404
    assert client.post(url, headers=headers, json={**body,'calendar_revision':4}).status_code == 409
    updated = post(endpoint(plan, 'recalculate'), body)
    assert client.post(url, headers=headers, json=body).status_code == 409
    assert client.post('/api/v1/'+endpoint(plan, 'commit'), headers=headers, json={
        'consent':True, **body}).status_code == 409
    assert updated['revision'] == plan['revision']+1 and updated['candidate_id'] == plan['candidate_id']
    segments = updated['suggestions']
    assert segments[1] == fixed
    assert segments[0]['starts_at'] == first['starts_at']
    assert segments[2]['starts_at'] == fixed['ends_at']
    assert segments[3]['starts_at'] == segments[2]['ends_at']
    assert updated['recalculation'] == {'fixed_segments':1,'fixed_minutes':30,'changed_segments':2}
    assert sum(s['scheduled_minutes'] for s in segments if s['task_id']==before) == 90
    assert len(client.get('/api/v1/schedule', headers=headers).json()['data']) == 1
    # Repeating the operation on the new revision cannot double-count the pin.
    again = post(endpoint(updated, 'recalculate'), {**body,'revision':updated['revision']})
    assert again['suggestions'] == segments
    assert again['recalculation']['changed_segments'] == 0
    commit = dict(consent=True,revision=again['revision'],calendar_revision=5)
    assert post(endpoint(again,'commit'),commit)['saved_count'] == 4
    assert post(endpoint(again,'commit'),commit)['idempotent']
    assert len(client.get('/api/v1/schedule',headers=headers).json()['data']) == 5


def test_all_fixed_and_partial_coverage(monkeypatch):
    freeze_schedule_clock(monkeypatch, '2026-10-20T07:50:00+08:00')
    owner, case = setup_case('partial-recalc@example.com')
    headers = head(owner)
    base = '/api/v1/schedule/drafts'
    plan = client.post(base,headers=headers,json={'case_id':case,
        'window_start':'2026-10-20T08:00:00+08:00','window_end':'2026-10-20T08:30:00+08:00'}).json()['data']
    segment, = plan['suggestions']
    edited = client.post(base+'/'+plan['draft_id']+'/revisions', headers=headers,json={
        'revision':1,'task_id':segment['task_id'],'segment_index':1,'starts_at':segment['starts_at'],
        'fixed':True}).json()['data']
    updated = client.post(base+'/'+edited['draft_id']+'/recalculate', headers=headers,json={'revision':2}).json()['data']
    assert updated['suggestions'] == edited['suggestions']
    assert [s['task_id'] for s in updated['unscheduled']] == [s['task_id'] for s in plan['unscheduled']]
    assert updated['unscheduled'][0]['detail']
    assert updated['recalculation']['changed_segments'] == 0
    assert client.get('/api/v1/schedule',headers=headers).json()['data'] == []


def test_no_solution_preserves_version_and_explains_failure(monkeypatch):
    freeze_schedule_clock(monkeypatch, '2026-10-20T07:50:00+08:00')
    owner, case = setup_case('infeasible-recalc@example.com')
    headers = head(owner)
    base = '/api/v1/schedule/drafts'
    plan = client.post(base, headers=headers, json={'case_id':case,
        'window_start':'2026-10-20T08:00:00+08:00','window_end':'2026-10-20T08:15:00+08:00'}).json()['data']
    assert not plan['suggestions']
    for _ in range(2):
        response = client.post(base+'/'+plan['draft_id']+'/recalculate', headers=headers,json={'revision':1})
        assert response.status_code == 409
        detail = response.json()['detail']
        assert detail['code'] == 'RECALCULATION_INFEASIBLE' and '可用时段不足' in detail['message']
    assert client.get('/api/v1/schedule',headers=headers).json()['data'] == []
