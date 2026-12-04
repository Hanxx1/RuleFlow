"""Default v23 initialization and confirmation; no live model or private data."""
from copy import deepcopy
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing, contextmanager
import json
from pathlib import Path
import sqlite3
from urllib.parse import quote

import pytest

from app.db_migrations import v024_confirmation_mapping as migration
from app.services.notice_candidate_confirmation import (
    ConfirmationError, confirm_candidate, read_confirmation,
)
from app.services.notice_candidate_storage import save_candidate_decision
from app.services.documents import content_path
from app.services.review import ReviewError, confirm_review, read_review, require_confirmed
from helpers import client, head
from test_notice_candidate_service import setup
from test_notice_candidate_storage import stored_setup, publish, decide
from test_notice_candidate_generation import Model
from test_v022_task_evidence_scope import old_database


@pytest.fixture
def ready(stored_setup):
    kwargs, connection, _ = stored_setup
    result = publish(stored_setup)
    decide(stored_setup, result)
    return kwargs, connection, result


def arguments(ready, **patch):
    kwargs, _, result = ready
    return dict(open_connection=kwargs['open_connection'], owner_id=kwargs['owner_id'],
        set_id=result['id'], candidate_id=result['candidates'][0]['id'],
        original_root=kwargs['original_root'], request={
            'operation_key': 'confirm-1', 'expected_analysis_version': result['analysis_version'],
            'expected_batch_revision': result['batch_revision'],
            'expected_snapshot_sha256': result['snapshot_sha256'], 'expected_decision_revision': 1,
            'action': 'create_case', 'source_refs': result['candidates'][0]['candidate']['source_refs'],
            'consent': True, **patch})


def test_create_gates_tasks_and_replays_after_source_and_review_changes(ready):
    kwargs, c, result = ready
    old_batch = dict(c.execute('SELECT * FROM import_batches').fetchone())
    receipt = confirm_candidate(**arguments(ready))
    case = c.execute('SELECT * FROM cases WHERE id=?', (receipt['case_id'],)).fetchone()
    assert case['title'] == '人工核对标题' and case['relevance'] == 'UNKNOWN'
    assert receipt['review_status'] == 'needs_confirmation'
    assert c.execute('SELECT COUNT(*) FROM tasks').fetchone()[0] == 0
    assert c.execute('SELECT COUNT(*) FROM notice_candidate_case_links').fetchone()[0] == 1
    assert c.execute('SELECT COUNT(*) FROM notice_candidate_evidence_links').fetchone()[0] == 1
    assert dict(c.execute('SELECT * FROM import_batches').fetchone()) == old_batch
    with pytest.raises(ReviewError, match='请先核对'):
        require_confirmed(c, kwargs['owner_id'], receipt['case_id'])
    review = read_review(c, kwargs['owner_id'], receipt['case_id'])
    confirm_review(c, kwargs['owner_id'], receipt['case_id'], review['revision'],
        [a['id'] for a in review['candidate']['actions']], None, None, True)
    c.commit()
    assert c.execute('SELECT COUNT(*) FROM tasks').fetchone()[0] == 1
    c.execute('UPDATE import_batches SET revision=revision+1')
    c.commit()
    assert confirm_candidate(**arguments(ready)) == receipt
    assert read_confirmation(kwargs['open_connection'], owner_id=kwargs['owner_id'],
        operation_key='confirm-1') == receipt
    assert c.execute('SELECT COUNT(*) FROM cases').fetchone()[0] == 1


@pytest.mark.parametrize('patch,code', [
    ({'consent': False}, 'CONFIRMATION_CONSENT_REQUIRED'),
    ({'consent': 1}, 'CONFIRMATION_INVALID'),
    ({'expected_analysis_version': True}, 'CONFIRMATION_INVALID'),
    ({'expected_decision_revision': 0}, 'CONFIRMATION_INVALID'),
    ({'operation_key': ' '}, 'CONFIRMATION_INVALID'),
    ({'source_refs': []}, 'CONFIRMATION_INVALID'),
    ({'expected_decision_revision': 2}, 'CANDIDATE_STALE'),
    ({'expected_batch_revision': 999}, 'CANDIDATE_STALE'),
    ({'expected_snapshot_sha256': '0'*64}, 'CANDIDATE_STALE'),
    ({'source_refs': ['forged-ref']}, 'CANDIDATE_STALE'),
])
def test_bad_request_is_zero_write(ready, patch, code):
    _, c, _ = ready
    before = list(c.iterdump())
    with pytest.raises(ConfirmationError, match=f'^{code}$'):
        confirm_candidate(**arguments(ready, **patch))
    assert list(c.iterdump()) == before


@pytest.mark.parametrize('mutation', ['line', 'bytes', 'missing', 'revision', 'new_set'])
def test_stale_inputs_are_zero_write(ready, mutation):
    kwargs, c, _ = ready
    document = c.execute('SELECT id FROM documents').fetchone()[0]
    if mutation == 'line':
        c.execute("UPDATE document_lines SET text='changed'")
    elif mutation == 'revision':
        c.execute('UPDATE import_batches SET revision=revision+1')
    elif mutation == 'new_set':
        from app.services.notice_candidate_storage import generate_and_store_notice_candidates
        generate_and_store_notice_candidates(**kwargs)
    elif mutation == 'bytes':
        content_path(kwargs['original_root'], kwargs['owner_id'], document).write_bytes(b'changed')
    else:
        content_path(kwargs['original_root'], kwargs['owner_id'], document).unlink()
    c.commit()
    before = list(c.iterdump())
    with pytest.raises(ConfirmationError, match='^(SOURCE_STALE|CANDIDATE_STALE)$'):
        confirm_candidate(**arguments(ready))
    assert list(c.iterdump()) == before


def test_ignore_locks_candidate_without_creating_formal_resources(ready):
    kwargs, c, result = ready
    item = result['candidates'][0]
    save_candidate_decision(kwargs['open_connection'], owner_id=kwargs['owner_id'], set_id=result['id'],
        candidate_id=item['id'], expected_decision_revision=1, original_root=kwargs['original_root'],
        decision={'action': 'ignore', 'title': '暂不办理', 'source_refs': []})
    args = arguments(ready, action='ignore', source_refs=[], expected_decision_revision=2)
    receipt = confirm_candidate(**args)
    assert receipt['case_id'] is None and receipt['evidence_map'] == []
    for table in ('cases', 'evidence', 'tasks', 'case_reviews', 'notice_candidate_case_links'):
        assert c.execute(f'SELECT COUNT(*) FROM {table}').fetchone()[0] == 0
    assert confirm_candidate(**args) == receipt
    with pytest.raises(Exception, match='final candidate immutable'):
        c.execute('UPDATE notice_candidates SET decision_revision=decision_revision+1 WHERE id=?', (item['id'],))
    c.rollback()


def test_conflicting_key_and_second_terminal_attempt(ready):
    confirm_candidate(**arguments(ready))
    with pytest.raises(ConfirmationError, match='^OPERATION_KEY_CONFLICT$'):
        confirm_candidate(**arguments(ready, expected_batch_revision=999))
    with pytest.raises(ConfirmationError, match='^CANDIDATE_ALREADY_FINAL$'):
        confirm_candidate(**arguments(ready, operation_key='second'))


def test_owner_and_receipt_privacy(ready):
    kwargs, c, _ = ready
    args = arguments(ready)
    args['owner_id'] = 'other-owner'
    before = list(c.iterdump())
    with pytest.raises(ConfirmationError, match='^CANDIDATE_NOT_FOUND$'):
        confirm_candidate(**args)
    assert list(c.iterdump()) == before
    confirm_candidate(**arguments(ready))
    with pytest.raises(ConfirmationError, match='^CONFIRMATION_NOT_FOUND$'):
        read_confirmation(kwargs['open_connection'], owner_id='other-owner', operation_key='confirm-1')


def test_failure_after_case_review_and_receipt_insert_rolls_back_everything(ready):
    _, c, _ = ready
    c.execute("CREATE TRIGGER fail_mapping BEFORE INSERT ON notice_candidate_case_links "
              "BEGIN SELECT RAISE(ABORT,'injected failure'); END")
    c.commit()
    before = list(c.iterdump())
    with pytest.raises(Exception, match='injected failure'):
        confirm_candidate(**arguments(ready))
    assert list(c.iterdump()) == before


def test_link_preserves_existing_case_completed_task_and_review_actions(ready):
    kwargs, c, result = ready
    first = confirm_candidate(**arguments(ready))
    old = read_review(c, kwargs['owner_id'], first['case_id'])
    confirm_review(c, kwargs['owner_id'], first['case_id'], old['revision'],
        [a['id'] for a in old['candidate']['actions']], None, None, True)
    c.execute("UPDATE tasks SET status='done'")
    c.commit()
    before_case = dict(c.execute('SELECT * FROM cases').fetchone())
    before_task = dict(c.execute('SELECT * FROM tasks').fetchone())
    item = result['candidates'][1]
    save_candidate_decision(kwargs['open_connection'], owner_id=kwargs['owner_id'], set_id=result['id'],
        candidate_id=item['id'], expected_decision_revision=0, original_root=kwargs['original_root'],
        decision={'action': 'link_case', 'title': '关联', 'target_case_id': first['case_id'],
                  'source_refs': item['candidate']['source_refs']})
    args = arguments(ready, operation_key='link', action='link_case', target_case_id=first['case_id'],
                     expected_target_review_revision=old['revision'], source_refs=item['candidate']['source_refs'])
    args['candidate_id'] = item['id']
    stale = deepcopy(args)
    stale['request']['expected_target_review_revision'] = 0
    with pytest.raises(ConfirmationError, match='^CASE_REVIEW_STALE$'):
        confirm_candidate(**stale)
    receipt = confirm_candidate(**args)
    assert receipt['review_revision'] == old['revision'] + 1
    new = read_review(c, kwargs['owner_id'], first['case_id'])
    assert new['candidate']['actions'][:len(old['candidate']['actions'])] == old['candidate']['actions']
    assert dict(c.execute('SELECT * FROM cases').fetchone()) == before_case
    assert dict(c.execute('SELECT * FROM tasks').fetchone()) == before_task


def test_http_envelope_auth_no_store_and_receipt(ready):
    kwargs, _, result = ready
    # Existing test fixture provides its authenticated user through the synthetic
    # service setup; mint a normal access token using the auth test helper.
    from app.auth import issue
    owner = kwargs['owner_id']
    headers = {'Authorization': 'Bearer ' + issue(owner, 'access')}
    path = f"/api/v1/notice-candidate-sets/{result['id']}/candidates/{result['candidates'][0]['id']}/confirm"
    assert client.post(path, json=arguments(ready)['request']).status_code == 401
    response = client.post(path, headers=headers, json=arguments(ready)['request'])
    assert response.status_code == 200, response.text
    assert response.headers['cache-control'] == 'no-store'
    assert response.json()['request_id']
    recovered = client.get('/api/v1/notice-candidate-confirmations/confirm-1', headers=headers)
    assert recovered.json()['data'] == response.json()['data']
    assert recovered.headers['cache-control'] == 'no-store'


@pytest.mark.parametrize('key', ['A', 'Ab09_-', 'a' * 200,
    '550e8400-e29b-41d4-a716-446655440000'])
def test_safe_operation_keys_roundtrip_and_replay(ready, key):
    from app.auth import issue
    kwargs, c, result = ready
    headers = {'Authorization': 'Bearer ' + issue(kwargs['owner_id'], 'access')}
    path = f"/api/v1/notice-candidate-sets/{result['id']}/candidates/{result['candidates'][0]['id']}/confirm"
    request = arguments(ready, operation_key=key)['request']
    response = client.post(path, headers=headers, json=request)
    assert response.status_code == 200, response.text
    expected = response.json()['data']
    before = list(c.iterdump())
    recovered = client.get('/api/v1/notice-candidate-confirmations/' + key, headers=headers)
    assert recovered.status_code == 200, recovered.text
    assert recovered.json()['data'] == expected
    assert recovered.headers['cache-control'] == 'no-store'
    assert client.post(path, headers=headers, json=request).json()['data'] == expected
    assert list(c.iterdump()) == before


@pytest.mark.parametrize('key', ['', 'a' * 201, 'key/one', 'key\\one', '.', '..',
    'key%2Fone', 'key?one', 'key#one', ' key', 'key ', 'key\n', '键'])
def test_unsafe_operation_keys_rejected_before_writes_or_reads(ready, key):
    from app.auth import issue
    kwargs, c, result = ready
    headers = {'Authorization': 'Bearer ' + issue(kwargs['owner_id'], 'access')}
    before = list(c.iterdump())
    with pytest.raises(ConfirmationError, match='^CONFIRMATION_INVALID$'):
        confirm_candidate(**arguments(ready, operation_key=key))
    # Even internal receipt consumers reject the key before opening a connection.
    def unopened():
        pytest.fail('invalid key must not open a database connection')
    with pytest.raises(ConfirmationError, match='^CONFIRMATION_INVALID$'):
        read_confirmation(unopened, owner_id=kwargs['owner_id'], operation_key=key)
    path = f"/api/v1/notice-candidate-sets/{result['id']}/candidates/{result['candidates'][0]['id']}/confirm"
    rejected = client.post(path, headers=headers, json=arguments(ready, operation_key=key)['request'])
    assert rejected.status_code == 422
    assert rejected.headers['cache-control'] == 'no-store'
    recovered = client.get('/api/v1/notice-candidate-confirmations/' + quote(key, safe=''), headers=headers)
    # Empty/dot/slash segments do not resolve this route; other invalid segments
    # are rejected by its declared path validator.
    assert recovered.status_code in (404, 422), recovered.text
    if recovered.status_code == 422:
        assert recovered.headers['cache-control'] == 'no-store'
    assert list(c.iterdump()) == before


def test_operation_key_openapi_constraints_match_post_and_get():
    from app.main import app
    schema = app.openapi()
    body = schema['components']['schemas']['ConfirmationRequest']['properties']['operation_key']
    lookup = schema['paths']['/api/v1/notice-candidate-confirmations/{operation_key}']['get']
    parameter = next(p['schema'] for p in lookup['parameters'] if p['name'] == 'operation_key')
    for item in (body, parameter):
        assert item['pattern'] == r'^[A-Za-z0-9_-]{1,200}$'
        assert item['minLength'] == 1 and item['maxLength'] == 200


def test_two_candidates_http_confirmation_keeps_action_confirmation_separate(ready):
    from app.auth import issue

    kwargs, c, result = ready
    headers = {'Authorization': 'Bearer ' + issue(kwargs['owner_id'], 'access')}
    receipts = []
    initial_documents = [tuple(row) for row in c.execute('SELECT * FROM documents')]
    for index, item in enumerate(result['candidates']):
        if index:
            decide((kwargs, c, result), result, candidate_id=item['id'],
                   decision={'action': 'create_case', 'title': '第二项人工核对标题',
                             'source_refs': item['candidate']['source_refs']})
        args = arguments(ready, operation_key=f'multi-{index}',
                         source_refs=item['candidate']['source_refs'])
        path = f"/api/v1/notice-candidate-sets/{result['id']}/candidates/{item['id']}/confirm"
        response = client.post(path, headers=headers, json=args['request'])
        assert response.status_code == 200, response.text
        assert response.headers['cache-control'] == 'no-store'
        receipts.append(response.json()['data'])
        assert c.execute('SELECT COUNT(*) FROM tasks').fetchone()[0] == 0
        assert c.execute('SELECT COUNT(*) FROM cases').fetchone()[0] == index + 1

    assert len({receipt['case_id'] for receipt in receipts}) == 2
    assert [tuple(row) for row in c.execute('SELECT * FROM documents')] == initial_documents
    for receipt in receipts:
        case_id = receipt['case_id']
        with pytest.raises(ReviewError, match='请先核对'):
            require_confirmed(c, kwargs['owner_id'], case_id)
        response = client.get(f'/api/v1/cases/{case_id}/reviews', headers=headers)
        assert response.status_code == 200, response.text
        review = response.json()['data']
        action_ids = [item['id'] for item in review['candidate']['actions']]
        for action in review['candidate']['actions']:
            for ref in action['evidence_ids']:
                row = c.execute('SELECT owner_id,case_id FROM evidence WHERE id=?', (ref,)).fetchone()
                assert tuple(row) == (kwargs['owner_id'], case_id)
        response = client.post(f'/api/v1/cases/{case_id}/confirm', headers=headers,
                               json={'revision': review['revision'], 'action_ids': action_ids,
                                     'no_deadline': True, 'consent': True})
        assert response.status_code == 200, response.text
        assert c.execute('SELECT COUNT(*) FROM tasks WHERE case_id=?', (case_id,)).fetchone()[0] == len(action_ids)
        plan = client.get(f'/api/v1/cases/{case_id}/plan', headers=headers)
        assert plan.status_code == 200, plan.text
        assert len(plan.json()['data']['ordered_tasks']) == len(action_ids)
        recovered = client.get('/api/v1/notice-candidate-confirmations/' + receipt['operation_key'], headers=headers)
        assert recovered.status_code == 200
        assert recovered.json()['data'] == receipt
    assert c.execute('PRAGMA foreign_key_check').fetchall() == []


def test_partial_failure_retry_keeps_successful_receipt_and_unselected_candidate(ready):
    kwargs, c, result = ready
    first_receipt = confirm_candidate(**arguments(ready))
    second = result['candidates'][1]
    # Cancelling the remaining selection leaves it undecided and creates no task.
    undecided = c.execute('SELECT decision_revision,decision_json FROM notice_candidates WHERE id=?',
                         (second['id'],)).fetchone()
    assert tuple(undecided) == (0, None)
    assert c.execute('SELECT COUNT(*) FROM cases').fetchone()[0] == 1
    assert c.execute('SELECT COUNT(*) FROM tasks').fetchone()[0] == 0
    decide((kwargs, c, result), result, candidate_id=second['id'],
           decision={'action': 'create_case', 'title': '第二项',
                     'source_refs': second['candidate']['source_refs']})
    args = arguments(ready, operation_key='retry-second', source_refs=second['candidate']['source_refs'])
    args['candidate_id'] = second['id']
    # The first item is committed. Fail the second transaction after Case/Review
    # and its receipt have been inserted, rather than simulating a transport error.
    c.execute("CREATE TRIGGER fail_second BEFORE INSERT ON notice_candidate_case_links "
              "BEGIN SELECT RAISE(ABORT,'second item failed'); END")
    c.commit()
    before = list(c.iterdump())
    with pytest.raises(sqlite3.IntegrityError, match='second item failed'):
        confirm_candidate(**args)
    assert list(c.iterdump()) == before
    assert read_confirmation(kwargs['open_connection'], owner_id=kwargs['owner_id'],
                             operation_key='confirm-1') == first_receipt
    with pytest.raises(ConfirmationError, match='^CONFIRMATION_NOT_FOUND$'):
        read_confirmation(kwargs['open_connection'], owner_id=kwargs['owner_id'],
                          operation_key='retry-second')
    c.execute('DROP TRIGGER fail_second')
    c.commit()
    second_receipt = confirm_candidate(**args)
    completed = list(c.iterdump())
    assert confirm_candidate(**args) == second_receipt
    assert confirm_candidate(**arguments(ready)) == first_receipt
    assert list(c.iterdump()) == completed
    assert first_receipt['case_id'] != second_receipt['case_id']
    for table in ('cases', 'notice_candidate_confirmations', 'notice_candidate_case_links'):
        assert c.execute(f'SELECT COUNT(*) FROM {table}').fetchone()[0] == 2
    assert c.execute('SELECT COUNT(*) FROM tasks').fetchone()[0] == 0
    assert c.execute('PRAGMA foreign_key_check').fetchall() == []


@pytest.mark.parametrize('same_key', [True, False])
def test_competing_connections_create_only_one_case_and_receipt(ready, tmp_path, same_key):
    _, c, _ = ready
    database = tmp_path / 'confirmation.sqlite'
    with sqlite3.connect(database) as target:
        c.backup(target)

    @contextmanager
    def reopen():
        with closing(sqlite3.connect(database, timeout=10)) as connection:
            connection.row_factory = sqlite3.Row
            connection.execute('PRAGMA foreign_keys=ON')
            yield connection

    def run(index):
        args = arguments(ready, operation_key='same' if same_key else f'key-{index}')
        args['open_connection'] = reopen
        try:
            return confirm_candidate(**args)
        except ConfirmationError as exc:
            return exc.code

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(run, range(2)))
    if same_key:
        assert results[0] == results[1] and isinstance(results[0], dict)
    else:
        assert sum(isinstance(r, dict) for r in results) == 1
        assert 'CANDIDATE_ALREADY_FINAL' in results
    with reopen() as connection:
        for table in ('cases', 'notice_candidate_confirmations', 'notice_candidate_case_links'):
            assert connection.execute(f'SELECT COUNT(*) FROM {table}').fetchone()[0] == 1
        assert connection.execute('PRAGMA foreign_key_check').fetchall() == []


def test_archived_payload_is_exact_reviewed_sql_and_transactional(old_database, monkeypatch):
    from app import migration_runner as runner
    c, *_ = old_database
    upgrades = runner._load_upgrades()
    with monkeypatch.context() as previous:
        previous.setattr(runner, '_load_upgrades', lambda: upgrades[:2])
        runner.apply_schema_upgrades(c)
    reviewed = Path(__file__).resolve().parents[2] / 'docs/development/shared-migration-review/24-confirmation-mapping.sql'
    assert migration.SQL == reviewed.read_text(encoding='utf-8')
    with pytest.raises(RuntimeError, match='active FK-on transaction'):
        migration.apply(c)
    before = list(c.iterdump())
    c.execute('BEGIN IMMEDIATE')
    migration.apply(c)
    c.rollback()
    assert list(c.iterdump()) == before


def test_http_with_missing_confirmation_tables_is_explicitly_unavailable(setup):
    from app.auth import issue
    kwargs, c, *_ = setup
    # Simulate an incomplete deployment; the API must retain its missing-schema gate.
    for table in ('notice_candidate_evidence_links', 'notice_candidate_case_links',
                  'notice_candidate_confirmations'):
        c.execute(f'DROP TABLE {table}')
    c.commit()
    headers = {'Authorization': 'Bearer ' + issue(kwargs['owner_id'], 'access')}
    response = client.get('/api/v1/notice-candidate-confirmations/unknown', headers=headers)
    assert response.status_code == 503
    assert response.json()['detail']['code'] == 'CONFIRMATION_MIGRATION_REQUIRED'
    assert response.headers['cache-control'] == 'no-store'


def test_legacy_text_confirmation_does_not_fabricate_document_lines(stored_setup):
    kwargs, c, _ = stored_setup
    c.execute('DELETE FROM source_documents')
    c.execute("UPDATE import_sources SET kind='text',metadata_json='{}',extracted_text='请申请奖学金。'")
    c.commit()
    result = publish(stored_setup)
    decide(stored_setup, result)
    receipt = confirm_candidate(**arguments((kwargs, c, result)))
    evidence_id = receipt['evidence_map'][0]['evidence_id']
    assert c.execute('SELECT text FROM evidence WHERE id=?', (evidence_id,)).fetchone()[0] == '请申请奖学金。'
    assert not c.execute('SELECT 1 FROM evidence_lines WHERE evidence_id=?', (evidence_id,)).fetchone()


def test_same_document_line_in_two_cases_gets_distinct_case_evidence(ready, stored_setup):
    kwargs, c, first = ready
    first_receipt = confirm_candidate(**arguments(ready))
    second = publish(stored_setup)
    decide(stored_setup, second)
    second_receipt = confirm_candidate(**arguments((kwargs, c, second), operation_key='next-version'))
    assert first_receipt['case_id'] != second_receipt['case_id']
    first_id = first_receipt['evidence_map'][0]['evidence_id']
    second_id = second_receipt['evidence_map'][0]['evidence_id']
    assert first_id != second_id
    assert c.execute('SELECT document_id,line_id FROM evidence_lines WHERE evidence_id=?', (first_id,)).fetchone() == c.execute(
        'SELECT document_id,line_id FROM evidence_lines WHERE evidence_id=?', (second_id,)).fetchone()
    assert c.execute('PRAGMA foreign_key_check').fetchall() == []


def test_shared_source_aliases_and_unsupported_conditions_are_preserved(stored_setup):
    kwargs, c, _ = stored_setup
    model = Model({'requires_course_context': False, 'candidates': [{
        'title': '奖学金', 'source_refs': [
            {'ref': 'block:input-1-1', 'quote': '填写'},
            {'ref': 'block:input-1-1', 'quote': '申请表'}]}]})

    def complete(request, timeout):
        payload = json.loads(model(request))
        if request.phase == 'content':
            blocks = json.loads(request.user)['blocks']
            refs = {'evidence_ids': [block['id'] for block in blocks],
                    'evidence_quotes': {block['id']: block['text'] for block in blocks}}
            payload['tasks'][0].update(deepcopy(refs))
            payload['unsupported_conditions'] = [{'value': blocks[0]['id'], **deepcopy(refs)}]
        return json.dumps(payload, ensure_ascii=False)

    result = publish(stored_setup, complete=complete)
    decide(stored_setup, result)
    receipt = confirm_candidate(**arguments((kwargs, c, result)))
    review = read_review(c, kwargs['owner_id'], receipt['case_id'])
    action, = review['candidate']['actions']
    evidence_id = receipt['evidence_map'][0]['evidence_id']
    assert action['evidence_ids'] == [evidence_id]
    assert action['evidence_quotes'][evidence_id] == c.execute(
        'SELECT text FROM evidence WHERE id=?', (evidence_id,)).fetchone()[0]
    condition, = review['candidate']['analysis']['unsupported_conditions']
    assert condition['value'] == result['candidates'][0]['candidate']['analysis']['unsupported_conditions'][0]['value']
    assert condition['evidence_ids'] == [evidence_id]


def test_owner_cleanup_respects_confirmation_fk_order(ready):
    from app.demo.reset import OWNER_TABLES, _table_exists
    kwargs, c, _ = ready
    confirm_candidate(**arguments(ready))
    for table in OWNER_TABLES:
        if _table_exists(c, table):
            c.execute(f'DELETE FROM {table} WHERE owner_id=?', (kwargs['owner_id'],))
    c.commit()
    for table in ('notice_candidate_confirmations', 'notice_candidates', 'cases', 'evidence'):
        assert c.execute(f'SELECT COUNT(*) FROM {table}').fetchone()[0] == 0
    assert c.execute('PRAGMA foreign_key_check').fetchall() == []
