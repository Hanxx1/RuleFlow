"""Public saved-candidate and confirmation APIs using default v23 startup."""
from copy import deepcopy

from app.auth import issue
from helpers import client
from test_notice_candidate_confirmation import arguments
from test_notice_candidate_service import setup
from test_notice_candidate_storage import stored_setup, publish, decide


def test_public_save_confirm_lookup_reload_and_review_gate(stored_setup):
    kwargs, db, _ = stored_setup
    saved = publish(stored_setup)
    headers = {'Authorization': 'Bearer ' + issue(kwargs['owner_id'], 'access')}
    base = f"/api/v1/notice-candidate-sets/{saved['id']}/candidates/{saved['candidates'][0]['id']}"
    decision = {'action': 'create_case', 'title': '浏览器已核对事项',
                'source_refs': saved['candidates'][0]['candidate']['source_refs'], 'target_case_id': None}
    response = client.put(base + '/decision', headers=headers, json={
        'expected_decision_revision': 0, 'decision': decision})
    assert response.status_code == 200, response.text
    assert response.json()['data']['decision_revision'] == 1
    request = arguments((kwargs, db, saved))['request']
    response = client.post(base + '/confirm', headers=headers, json=request)
    assert response.status_code == 200, response.text
    receipt = response.json()['data']
    assert db.execute('SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1').fetchone()[0] == 24
    assert db.execute('SELECT name FROM schema_migrations WHERE version=23').fetchone()[0] == 'confirmation_mapping'
    assert db.execute('SELECT count(*) FROM tasks').fetchone()[0] == 0
    assert db.execute('SELECT title FROM cases WHERE id=?', (receipt['case_id'],)).fetchone()[0] == decision['title']
    before = list(db.iterdump())
    for path in (f"/api/v1/import-batches/{kwargs['batch_id']}/candidate-sets/latest",
                 f"/api/v1/notice-candidate-sets/{saved['id']}"):
        response = client.get(path, headers=headers)
        assert response.status_code == 200 and response.headers['cache-control'] == 'no-store'
        row = response.json()['data']['candidates'][0]
        assert row['confirmation'] == {'action': 'create_case', 'case_id': receipt['case_id']}
    lookup = '/api/v1/notice-candidate-confirmations/' + request['operation_key']
    assert client.get(lookup, headers=headers).json()['data'] == receipt
    assert client.post(base + '/confirm', headers=headers, json=request).json()['data'] == receipt
    response = client.put(base + '/decision', headers=headers, json={
        'expected_decision_revision': 1, 'decision': decision})
    assert response.status_code == 409 and response.json()['detail']['code'] == 'CANDIDATE_ALREADY_FINAL'
    assert list(db.iterdump()) == before


def test_other_owner_cannot_recover_receipt_or_change_final_decision(stored_setup):
    from helpers import account, head
    kwargs, db, _ = stored_setup
    saved = publish(stored_setup)
    decide(stored_setup, saved)
    args = arguments((kwargs, db, saved))
    base = f"/api/v1/notice-candidate-sets/{saved['id']}/candidates/{saved['candidates'][0]['id']}"
    headers = {'Authorization': 'Bearer ' + issue(kwargs['owner_id'], 'access')}
    assert client.post(base + '/confirm', headers=headers, json=args['request']).status_code == 200
    other = head(account('other-confirmation@example.org'))
    before = list(db.iterdump())
    assert client.get('/api/v1/notice-candidate-confirmations/confirm-1', headers=other).status_code == 404
    assert client.post(base + '/confirm', headers=other, json=args['request']).status_code == 404
    assert list(db.iterdump()) == before


def test_ignore_projection_and_stale_failure_preserve_independent_candidate(stored_setup):
    kwargs, db, _ = stored_setup
    saved = publish(stored_setup)
    headers = {'Authorization': 'Bearer ' + issue(kwargs['owner_id'], 'access')}
    first, second = saved['candidates']
    first_base = f"/api/v1/notice-candidate-sets/{saved['id']}/candidates/{first['id']}"
    decision = {'action': 'ignore', 'title': '暂不办理', 'source_refs': [], 'target_case_id': None}
    assert client.put(first_base + '/decision', headers=headers, json={
        'expected_decision_revision': 0, 'decision': decision}).status_code == 200
    request = arguments((kwargs, db, saved), action='ignore', source_refs=[])['request']
    assert client.post(first_base + '/confirm', headers=headers, json=request).status_code == 200
    second_base = f"/api/v1/notice-candidate-sets/{saved['id']}/candidates/{second['id']}"
    decision = {'action': 'create_case', 'title': '第二项',
                'source_refs': second['candidate']['source_refs'], 'target_case_id': None}
    assert client.put(second_base + '/decision', headers=headers, json={
        'expected_decision_revision': 0, 'decision': decision}).status_code == 200
    rejected = deepcopy(request)
    rejected.update(operation_key='second-key', action='create_case', source_refs=decision['source_refs'], expected_decision_revision=2)
    before = list(db.iterdump())
    response = client.post(second_base + '/confirm', headers=headers, json=rejected)
    assert response.status_code == 409 and response.json()['detail']['code'] == 'CANDIDATE_STALE'
    assert list(db.iterdump()) == before
    rows = client.get(f"/api/v1/notice-candidate-sets/{saved['id']}", headers=headers).json()['data']['candidates']
    assert rows[0]['confirmation'] == {'action': 'ignore', 'case_id': None}
    assert rows[1]['confirmation'] is None
    assert db.execute('SELECT count(*) FROM cases').fetchone()[0] == 0
