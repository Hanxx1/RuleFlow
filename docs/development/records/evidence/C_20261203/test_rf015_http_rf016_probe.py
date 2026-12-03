"""Run explicitly in an assembly of RF-015 HTTP and RF-016 5956f26."""
from app.auth import issue
from app.services.notice_candidate_confirmation import confirm_candidate
from helpers import client
from test_notice_candidate_confirmation import ready, arguments, stored_setup, setup


def test_real_confirmation_is_projected_and_prevents_http_draft_edit(ready):
    kwargs, connection, saved = ready
    headers = {'Authorization': 'Bearer ' + issue(kwargs['owner_id'], 'access')}
    receipt = confirm_candidate(**arguments(ready))
    before = list(connection.iterdump())
    response = client.get(f"/api/v1/import-batches/{kwargs['batch_id']}/candidate-sets/latest", headers=headers)
    assert response.status_code == 200
    row = response.json()['data']['candidates'][0]
    assert row['confirmation'] == {'action': 'create_case', 'case_id': receipt['case_id']}
    path = f"/api/v1/notice-candidate-sets/{saved['id']}/candidates/{row['id']}/decision"
    response = client.put(path, headers=headers, json={
        'expected_decision_revision': row['decision_revision'],
        'decision': {'action': 'ignore', 'title': '不能修改', 'source_refs': []}})
    assert response.status_code == 409
    assert response.json()['detail']['code'] == 'CANDIDATE_ALREADY_FINAL'
    assert list(connection.iterdump()) == before
