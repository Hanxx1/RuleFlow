"""Real authenticated v21/v22 API; synthetic candidates, no model network."""
import json
from pathlib import Path

import pytest

from app.auth import issue
from helpers import account, client, head
from test_notice_candidate_storage import stored_setup, setup, publish, decide
from test_notice_candidate_generation import Model


def headers(stored_setup):
    return {'Authorization': 'Bearer ' + issue(stored_setup[0]['owner_id'], 'access')}


@pytest.fixture(autouse=True)
def authenticated_token(stored_setup, monkeypatch):
    # Mint once before each test's snapshot: issue() legitimately inserts a
    # session, so issuing during every request would invalidate zero-write checks.
    value = headers(stored_setup)
    monkeypatch.setattr(__name__ + '.headers', lambda _: value)


def latest_url(stored_setup):
    return f"/api/v1/import-batches/{stored_setup[0]['batch_id']}/candidate-sets/latest"


def decision_url(saved):
    return f"/api/v1/notice-candidate-sets/{saved['id']}/candidates/{saved['candidates'][0]['id']}/decision"


def draft(saved, revision=0, **patch):
    return {'expected_decision_revision': revision, 'decision': {
        'action': 'create_case', 'title': '人工标题',
        'source_refs': saved['candidates'][0]['candidate']['source_refs'], **patch}}


def test_latest_unsaved_and_empty_are_distinct_and_do_not_generate(stored_setup):
    _, connection, rest = stored_setup
    before = list(connection.iterdump())
    response = client.get(latest_url(stored_setup), headers=headers(stored_setup))
    assert response.status_code == 200 and response.json()['data'] is None
    assert response.headers['cache-control'] == 'no-store'
    assert list(connection.iterdump()) == before and rest[2].requests == []
    model = Model({'requires_course_context': False, 'candidates': []})
    saved = publish(stored_setup, complete=lambda request, timeout: model(request))
    response = client.get(latest_url(stored_setup), headers=headers(stored_setup))
    assert response.json()['data']['id'] == saved['id']
    assert response.json()['data']['candidates'] == []


def test_projection_draft_restore_history_and_stale_are_read_only(stored_setup):
    kwargs, connection, rest = stored_setup
    first = publish(stored_setup)
    response = client.put(decision_url(first), headers=headers(stored_setup), json=draft(first))
    assert response.status_code == 200 and response.json()['data']['decision_revision'] == 1
    before = list(connection.iterdump())
    calls = len(rest[2].requests)
    response = client.get(latest_url(stored_setup), headers=headers(stored_setup))
    public = response.json()['data']
    assert public['candidates'][0]['decision']['title'] == '人工标题'
    assert public['candidates'][0]['confirmation'] is None
    assert 'source_snapshot' not in public
    assert kwargs['owner_id'] not in response.text
    assert str(kwargs['original_root']) not in response.text
    assert 'private-filename.txt' not in response.text
    reference = public['candidates'][0]['candidate']['references'][0]
    assert reference['line_id'] and reference['document_id'] and reference['quote']
    assert list(connection.iterdump()) == before and len(rest[2].requests) == calls
    newer = publish(stored_setup)
    historical = client.get(f"/api/v1/notice-candidate-sets/{first['id']}", headers=headers(stored_setup))
    assert historical.json()['data']['review_reasons'] == ['CANDIDATE_SET_SUPERSEDED']
    before = list(connection.iterdump())
    response = client.put(decision_url(first), headers=headers(stored_setup), json=draft(first, 1))
    assert response.status_code == 409
    assert list(connection.iterdump()) == before
    connection.execute('UPDATE import_batches SET revision=revision+1')
    connection.commit()
    current = client.get(latest_url(stored_setup), headers=headers(stored_setup)).json()['data']
    assert current['id'] == newer['id'] and current['review_required']


@pytest.mark.parametrize('action', ['create_case', 'link_case', 'ignore'])
def test_draft_actions_and_cas_conflict(stored_setup, action):
    saved = publish(stored_setup)
    kwargs, connection, _ = stored_setup
    patch = {'action': action}
    if action == 'ignore':
        patch['source_refs'] = []
    if action == 'link_case':
        target = client.post('/api/v1/cases', headers=headers(stored_setup),
                             json={'title': '已有事项', 'category': 'other'}).json()['data']['id']
        patch['target_case_id'] = target
    response = client.put(decision_url(saved), headers=headers(stored_setup), json=draft(saved, **patch))
    assert response.status_code == 200, response.text
    before = list(connection.iterdump())
    response = client.put(decision_url(saved), headers=headers(stored_setup), json=draft(saved, **patch))
    assert response.status_code == 409
    assert response.json()['detail']['code'] == 'CANDIDATE_DECISION_STALE'
    assert response.headers['cache-control'] == 'no-store'
    assert list(connection.iterdump()) == before
    assert connection.execute('SELECT COUNT(*) FROM tasks').fetchone()[0] == 0


@pytest.mark.parametrize('status', ['draft', 'review', 'in_progress', 'archived', 'done'])
def test_link_draft_rechecks_target_status_under_write_lock(stored_setup, status):
    saved = publish(stored_setup)
    _, connection, _ = stored_setup
    target = client.post('/api/v1/cases', headers=headers(stored_setup),
        json={'title': '目标事项', 'category': 'other'}).json()['data']['id']
    connection.execute('UPDATE cases SET status=? WHERE id=?', (status, target))
    connection.commit()
    before = list(connection.iterdump())
    response = client.put(decision_url(saved), headers=headers(stored_setup),
        json=draft(saved, action='link_case', target_case_id=target))
    if status in {'draft', 'review', 'in_progress'}:
        assert response.status_code == 200, response.text
    else:
        assert response.status_code == 409, response.text
        assert response.json()['detail']['code'] == 'CASE_NOT_WRITABLE'
        assert response.headers['cache-control'] == 'no-store'
        assert list(connection.iterdump()) == before


@pytest.mark.parametrize('kind', ['latest', 'history', 'decision'])
def test_no_auth_and_cross_owner_are_hidden(stored_setup, kind):
    saved = publish(stored_setup)
    url = {'latest': latest_url(stored_setup), 'history': f"/api/v1/notice-candidate-sets/{saved['id']}",
           'decision': decision_url(saved)}[kind]
    call = lambda auth: (client.put(url, headers=auth, json=draft(saved)) if kind == 'decision'
                         else client.get(url, headers=auth))
    assert call({}).status_code == 401
    other = account('candidate-foreign@example.com')
    before = list(stored_setup[1].iterdump())
    response = call(head(other))
    assert response.status_code == 404
    assert response.headers['cache-control'] == 'no-store'
    assert saved['id'] not in response.text
    assert list(stored_setup[1].iterdump()) == before


@pytest.mark.parametrize('mutation', ['extra', 'bool_revision', 'private_title', 'invalid_action'])
def test_invalid_input_does_not_echo_private_draft_or_write(stored_setup, mutation):
    saved = publish(stored_setup)
    value = draft(saved)
    secret = 'private-invalid-secret'
    if mutation == 'extra': value['owner_id'] = secret
    elif mutation == 'bool_revision': value['expected_decision_revision'] = True
    elif mutation == 'private_title': value['decision']['title'] = [secret]
    else: value['decision']['action'] = secret
    before = list(stored_setup[1].iterdump())
    response = client.put(decision_url(saved), headers=headers(stored_setup), json=value)
    assert response.status_code == 422 and secret not in response.text
    assert response.headers['cache-control'] == 'no-store'
    assert list(stored_setup[1].iterdump()) == before


@pytest.mark.parametrize('action', ['create_case', 'link_case', 'ignore'])
def test_formal_receipt_locks_draft_with_controlled_conflict(stored_setup, action):
    saved = publish(stored_setup)
    kwargs, connection, _ = stored_setup
    # Default initialization includes the reviewed v23 registry from #89.
    case_id = None
    if action != 'ignore':
        case_id = client.post('/api/v1/cases', headers=headers(stored_setup),
            json={'title': '已确认事项', 'category': 'other'}).json()['data']['id']
    selected = {'action': action, 'title': '核对结果',
                'source_refs': [] if action == 'ignore' else saved['candidates'][0]['candidate']['source_refs']}
    if action == 'link_case':
        selected['target_case_id'] = case_id
    decide(stored_setup, saved, decision=selected)
    from app.services.notice_candidate_confirmation import confirm_candidate
    from test_notice_candidate_confirmation import arguments
    patch = {'action': action, 'source_refs': selected['source_refs']}
    if action == 'link_case':
        patch.update(target_case_id=case_id, expected_target_review_revision=0)
    receipt = confirm_candidate(**arguments((kwargs, connection, saved), **patch))
    public_receipt = {key: receipt[key] for key in ('action', 'case_id')}
    before = list(connection.iterdump())
    response = client.put(decision_url(saved), headers=headers(stored_setup), json=draft(saved, 1))
    assert response.status_code == 409
    assert response.json()['detail']['code'] == 'CANDIDATE_ALREADY_FINAL'
    current = client.get(latest_url(stored_setup), headers=headers(stored_setup)).json()['data']
    assert current['candidates'][0]['confirmation'] == public_receipt
    assert list(connection.iterdump()) == before


def test_no_generation_endpoint_is_registered(stored_setup):
    response = client.post(latest_url(stored_setup).removesuffix('/latest'),
                           headers=headers(stored_setup), json={})
    assert response.status_code in {404, 405}


def test_unexpected_failure_is_no_store_and_does_not_disclose_source_details(stored_setup, monkeypatch):
    from app.api import notice_candidate_sets as routes

    def failure(*args, **kwargs):
        raise RuntimeError('private-source-path-and-content')

    monkeypatch.setattr(routes, '_read', failure)
    response = client.get(latest_url(stored_setup), headers=headers(stored_setup))
    assert response.status_code == 500
    assert response.headers['cache-control'] == 'no-store'
    assert response.json()['detail']['code'] == 'CANDIDATE_INTERNAL_ERROR'
    assert 'private-source-path-and-content' not in response.text
