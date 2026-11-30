from app import auth
from app.bootstrap import database
from helpers import account, client, head
from schedule_clock import freeze_schedule_clock
from test_schedule_drafts import setup_case


def test_persisted_completion_is_scoped_to_one_segment(monkeypatch, tmp_path):
    freeze_schedule_clock(monkeypatch, '2026-10-20T07:59:00+08:00')
    monkeypatch.setattr(auth, 'DB', tmp_path / 'completion.sqlite')
    database()
    owner, case_id = setup_case('completion@example.com')
    headers = head(owner)
    other = head(account('other-completion@example.com'))
    tasks = client.get(f'/api/v1/cases/{case_id}/plan', headers=headers).json()['data']['ordered_tasks']
    task_id = tasks[0]['id']
    planning = client.put(f'/api/v1/tasks/{task_id}/planning', headers=headers,
                          json={'duration_minutes': 90, 'splittable': True, 'max_chunk_minutes': 30})
    assert planning.status_code == 200
    draft = client.post('/api/v1/schedule/drafts', headers=headers, json={
        'task_ids': [task_id], 'window_start': '2026-10-20T08:00:00+08:00',
        'window_end': '2026-10-20T18:00:00+08:00'}).json()['data']
    saved = client.post('/api/v1/schedule/drafts/'+draft['draft_id']+'/commit',
                        headers=headers, json={'consent': True})
    assert saved.json()['data']['saved_count'] == 3

    def items():
        return client.get('/api/v1/schedule', headers=headers, params={'task_id': task_id}).json()['data']

    def task_row():
        with auth.conn() as c:
            return dict(c.execute('SELECT * FROM tasks WHERE id=?', (task_id,)).fetchone())

    # Simulate the version-19 DB containing existing items, then run normal startup.
    with auth.conn() as c:
        c.execute('DROP TABLE schedule_item_completions')
        c.execute('DELETE FROM schema_migrations WHERE version=20')
    database()
    original = items()
    task = task_row()
    assert [s['completed'] for s in original] == [False, False, False]
    target = original[1]['id']
    url = f'/api/v1/schedule/items/{target}/completion'
    assert client.put(url, headers=other, json={'completed': True}).status_code == 404
    assert client.put(url, headers=headers, json={'completed': 'false'}).status_code == 422
    for completed in (True, True, False, False):
        response = client.put(url, headers=headers, json={'completed': completed})
        assert response.json()['data'] == {'id': target, 'completed': completed}
        database()  # Reinitialize and read over separate on-disk connections.
        assert items() == [dict(s, completed=completed) if s['id']==target else s for s in original]
        assert task_row() == task
        assert client.put(url, headers=other, json={'completed': False}).status_code == 404

    # Even completing the last outstanding segment cannot change the task.
    for segment in original:
        path = '/api/v1/schedule/items/'+segment['id']+'/completion'
        assert client.put(path, headers=headers, json={'completed': True}).status_code == 200
    assert all(s['completed'] for s in items()) and task_row() == task
    assert client.delete(f'/api/v1/schedule/items/{target}', headers=headers).status_code == 200
    assert client.put(url, headers=headers, json={'completed': True}).status_code == 404
    with auth.conn() as c:
        assert not c.execute('SELECT 1 FROM schedule_item_completions WHERE item_id=?', (target,)).fetchone()
