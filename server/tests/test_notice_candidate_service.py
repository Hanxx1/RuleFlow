"""Real source/storage reads with an injected model; no live Provider or new API."""
from contextlib import contextmanager
from dataclasses import FrozenInstanceError

import pytest

from app.ai import AIInvalidOutput, AIUnavailable
from app.auth import conn
from app.services.documents import document_root
from app.services.notice_candidate_service import preview_notice_candidates
from app.services.notice_candidate_validation import CandidateValidationError
from app.services.notice_source_snapshot import SourceSnapshotError
from helpers import account, client, head
from test_notice_candidate_generation import Model


class Clock:
    value = 0.0

    def __call__(self):
        return self.value


@pytest.fixture
def setup():
    owner = account('service-owner@example.com')
    batch = client.post('/api/v1/import-batches', headers=head(owner), json={}).json()['data']['id']
    response = client.post(f'/api/v1/import-batches/{batch}/sources/files', headers=head(owner),
                           data={'consent': 'true'}, files={'files': (
                               'private-filename.txt', '请填写奖学金申请表。\n请提交助学金证明。'.encode(),
                               'text/plain')})
    assert response.status_code == 200
    connection = conn()
    revision = connection.execute('SELECT revision FROM import_batches WHERE id=?', (batch,)).fetchone()[0]
    source = connection.execute('SELECT id FROM import_sources WHERE batch_id=?', (batch,)).fetchone()[0]
    state = {'active': False, 'reads': 0, 'closed': 0}

    @contextmanager
    def open_connection():
        assert not state['active']
        state['active'] = True
        state['reads'] += 1
        try:
            yield connection
        finally:
            state['active'] = False
            state['closed'] += 1

    clock, model, timeouts = Clock(), Model(), []

    def complete(request, timeout):
        assert not state['active'] and not connection.in_transaction
        timeouts.append(timeout)
        clock.value += 2
        return model(request)

    kwargs = dict(open_connection=open_connection, owner_id=owner['user']['id'],
                  batch_id=batch, expected_revision=revision, original_root=document_root(),
                  source_ids=(source,), consent=True, complete=complete, _clock=clock)
    return kwargs, connection, state, clock, model, timeouts


def test_real_reads_release_scope_before_generation_and_project_only_review_data(setup):
    kwargs, connection, state, clock, model, timeouts = setup
    before = list(connection.iterdump())
    result = preview_notice_candidates(**kwargs)
    data = result.review_data()
    assert data['persisted'] is False and len(data['candidates']) == 2
    assert data['batch_revision'] == kwargs['expected_revision']
    assert data['selected_source_ids'] == list(kwargs['source_ids'])
    assert state == {'active': False, 'reads': 2, 'closed': 2}
    assert timeouts == [25, 25, 25] and len(model.requests) == 3
    assert list(connection.iterdump()) == before
    assert kwargs['owner_id'] not in result.review_json
    assert 'private-filename.txt' not in result.review_json
    assert str(kwargs['original_root']) not in result.review_json
    assert '_source_texts' not in result.review_json
    for item in data['candidates']:
        assert item['eligibility'] == 'UNKNOWN'
        assert 'USER_REVIEW_REQUIRED' in item['review_reasons']
        assert all(0 <= ref['source_ref_index'] < len(item['source_refs'])
                   for ref in item['content_refs'])
    data['candidates'].clear()
    assert len(result.review_data()['candidates']) == 2
    with pytest.raises(FrozenInstanceError):
        result.review_json = '{}'


@pytest.mark.parametrize('patch,code', [
    ({'consent': False}, 'CANDIDATE_CONSENT_REQUIRED'),
    ({'consent': 1}, 'CANDIDATE_CONSENT_REQUIRED'),
    ({'owner_id': ''}, 'CANDIDATE_CONTEXT_INVALID'),
    ({'batch_id': ' '}, 'CANDIDATE_CONTEXT_INVALID'),
    ({'expected_revision': True}, 'CANDIDATE_CONTEXT_INVALID'),
    ({'expected_revision': -1}, 'CANDIDATE_CONTEXT_INVALID'),
    ({'source_ids': ()}, 'CANDIDATE_SELECTION_INVALID'),
    ({'source_ids': ['source']}, 'CANDIDATE_SELECTION_INVALID'),
    ({'source_ids': ('x', 'x')}, 'CANDIDATE_SELECTION_INVALID'),
    ({'source_ids': ('x' * 201,)}, 'CANDIDATE_SELECTION_INVALID'),
    ({'source_ids': (None,)}, 'CANDIDATE_SELECTION_INVALID'),
    ({'total_timeout_seconds': float('nan')}, 'CANDIDATE_TIMEOUT_INVALID'),
    ({'total_timeout_seconds': float('inf')}, 'CANDIDATE_TIMEOUT_INVALID'),
    ({'total_timeout_seconds': True}, 'CANDIDATE_TIMEOUT_INVALID'),
    ({'total_timeout_seconds': 61}, 'CANDIDATE_TIMEOUT_INVALID'),
    ({'total_timeout_seconds': 10 ** 1000}, 'CANDIDATE_TIMEOUT_INVALID'),
    ({'per_call_timeout_seconds': 0}, 'CANDIDATE_TIMEOUT_INVALID'),
    ({'max_calls': True}, 'CANDIDATE_CALL_LIMIT_INVALID'),
    ({'max_calls': 22}, 'CANDIDATE_CALL_LIMIT_INVALID'),
])
def test_invalid_call_rejected_before_connection_or_model(patch, code):
    def forbidden(*args):
        pytest.fail('invalid request must not read or generate')
    kwargs = dict(open_connection=forbidden, owner_id='owner', batch_id='batch',
                  expected_revision=0, original_root=None, source_ids=('source',),
                  consent=True, complete=forbidden)
    with pytest.raises(CandidateValidationError, match=f'^{code}$'):
        preview_notice_candidates(**(kwargs | patch))


@pytest.mark.parametrize('foreign', [False, True])
def test_revision_or_owner_failure_never_generates_and_releases_scope(setup, foreign):
    kwargs, connection, state, _, model, _ = setup
    patch = {'owner_id': 'another-owner'} if foreign else {'expected_revision': 999}
    code = 'BATCH_NOT_FOUND' if foreign else 'IMPORT_BATCH_STALE'
    before = list(connection.iterdump())
    with pytest.raises(SourceSnapshotError, match=f'^{code}$'):
        preview_notice_candidates(**(kwargs | patch))
    assert not model.requests and not state['active'] and state['closed'] == 1
    assert list(connection.iterdump()) == before


def test_outer_transaction_is_not_committed_or_used_by_service(setup):
    kwargs, connection, state, _, model, _ = setup
    connection.execute('BEGIN')
    try:
        with pytest.raises(CandidateValidationError, match='^CANDIDATE_READ_TRANSACTION_ACTIVE$'):
            preview_notice_candidates(**kwargs)
        assert connection.in_transaction and not model.requests
        assert not state['active']
    finally:
        connection.rollback()


def test_remaining_time_shrinks_across_all_calls(setup):
    kwargs, _, _, _, model, timeouts = setup
    result = preview_notice_candidates(**(kwargs | {'total_timeout_seconds': 7}))
    assert len(result.review_data()['candidates']) == 2
    assert timeouts == [7, 5, 3] and len(model.requests) == 3


def test_late_reply_is_discarded_without_starting_another_model_call(setup):
    kwargs, connection, _, _, model, timeouts = setup
    before = list(connection.iterdump())
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_DEADLINE_EXCEEDED$'):
        preview_notice_candidates(**(kwargs | {'total_timeout_seconds': 2}))
    assert len(model.requests) == 1 and timeouts == [2]
    assert list(connection.iterdump()) == before


@pytest.mark.parametrize('phase', ['partition', 'content'])
def test_per_call_timeout_rejects_late_reply_before_total_deadline(setup, phase):
    kwargs, connection, state, clock, model, timeouts = setup
    before = list(connection.iterdump())

    def complete(request, timeout):
        timeouts.append(timeout)
        clock.value += 2 if request.phase == phase else 0.25
        return model(request)

    with pytest.raises(CandidateValidationError, match='^CANDIDATE_DEADLINE_EXCEEDED$'):
        preview_notice_candidates(**(kwargs | {
            'complete': complete, 'per_call_timeout_seconds': 1,
            'total_timeout_seconds': 60,
        }))
    expected_calls = 1 if phase == 'partition' else 2
    assert len(model.requests) == expected_calls
    assert timeouts == [1] * expected_calls
    assert clock.value < 60
    assert state == {'active': False, 'reads': 1, 'closed': 1}
    assert list(connection.iterdump()) == before


@pytest.mark.parametrize('error,code', [
    (TimeoutError, 'CANDIDATE_DEADLINE_EXCEEDED'),
    (AIInvalidOutput, 'CANDIDATE_OUTPUT_INVALID'),
    (AIUnavailable, 'CANDIDATE_ANALYSIS_UNAVAILABLE'),
])
def test_known_transport_failures_return_content_free_errors_without_retry(setup, error, code):
    kwargs, _, state, _, _, _ = setup
    calls = []
    def fail(request, timeout):
        calls.append(request)
        raise error('private-token and model response')
    with pytest.raises(CandidateValidationError, match=f'^{code}$') as caught:
        preview_notice_candidates(**(kwargs | {'complete': fail}))
    assert len(calls) == 1 and not state['active']
    assert caught.value.__suppress_context__
    assert 'private-token' not in str(caught.value)


def test_source_change_during_generation_cannot_return_a_review(setup):
    kwargs, connection, _, _, model, _ = setup
    def complete(request, timeout):
        raw = model(request)
        if request.phase == 'partition':
            with connection:
                connection.execute('UPDATE import_batches SET revision=revision+1 WHERE id=?',
                                   (kwargs['batch_id'],))
        return raw
    with pytest.raises(SourceSnapshotError, match='^IMPORT_BATCH_STALE$'):
        preview_notice_candidates(**(kwargs | {'complete': complete}))
    assert connection.execute('SELECT count(*) FROM cases').fetchone()[0] == 0


def test_unselected_source_is_not_sent_to_model_or_projected(setup):
    kwargs, connection, _, _, model, _ = setup
    # Upload a second source under the same authenticated owner; choose only
    # the original. A batch's available sources are not automatic consent.
    from app.services.notice_source_snapshot import read_source_snapshot
    snapshot = read_source_snapshot(connection, kwargs['owner_id'], kwargs['batch_id'],
                                    kwargs['expected_revision'], original_root=kwargs['original_root'])
    original = snapshot['sources'][0]
    with connection:
        connection.execute(
            'INSERT INTO import_sources (id,batch_id,owner_id,kind,name,status,extracted_text,metadata_json,created_at,updated_at) '
            'SELECT ?,batch_id,owner_id,?, ?,status,?, ?,created_at,updated_at FROM import_sources WHERE id=?',
            ('unselected-source', 'text', 'private other notice',
             'Unselected confidential source body.', '{}', original['source_id']))
    before = list(connection.iterdump())
    result = preview_notice_candidates(**kwargs)
    assert 'Unselected confidential' not in result.review_json
    assert all('Unselected confidential' not in request.user for request in model.requests)
    assert list(connection.iterdump()) == before


def test_failure_on_later_candidate_returns_no_partial_review_or_writes(setup):
    kwargs, connection, _, _, model, _ = setup
    before = list(connection.iterdump())
    calls = []
    def complete(request, timeout):
        calls.append(request)
        if len(calls) == 3:
            raise AIUnavailable('private failure after first content result')
        return model(request)
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_ANALYSIS_UNAVAILABLE$'):
        preview_notice_candidates(**(kwargs | {'complete': complete}))
    assert len(calls) == 3 and list(connection.iterdump()) == before


def test_valid_empty_result_still_rechecks_source_and_remains_empty(setup):
    kwargs, connection, state, _, _, _ = setup
    model = Model({'requires_course_context': False, 'candidates': []})
    before = list(connection.iterdump())
    result = preview_notice_candidates(**(kwargs | {'complete': lambda request, timeout: model(request)}))
    assert result.review_data()['candidates'] == [] and state['reads'] == 2
    assert len(model.requests) == 1 and list(connection.iterdump()) == before


def test_deadline_after_final_read_rejects_even_an_empty_result(setup):
    kwargs, _, state, clock, _, _ = setup
    original_open = kwargs['open_connection']
    @contextmanager
    def slow_final_read():
        with original_open() as connection:
            yield connection
        if state['reads'] == 2:
            clock.value += 60
    model = Model({'requires_course_context': False, 'candidates': []})
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_DEADLINE_EXCEEDED$'):
        preview_notice_candidates(**(kwargs | {'open_connection': slow_final_read,
                                             'complete': lambda request, timeout: model(request)}))
    assert state['closed'] == 2
