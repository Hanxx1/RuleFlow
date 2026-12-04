"""Real isolated import/storage with a synthetic model; no live credentials."""
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from contextlib import closing, contextmanager
import hashlib
import json
import sqlite3
from pathlib import Path

import pytest

from app.db_migrations import v021_candidate_storage as migration
from app.services.documents import content_path
from app.services.notice_candidate_storage import (
    _candidate, generate_and_store_notice_candidates, read_candidate_set, save_candidate_decision,
    read_latest_candidate_set,
)
from app.services.notice_candidate_validation import CandidateValidationError
from app.services.notice_source_snapshot import SourceSnapshotError
from test_notice_candidate_service import setup
from test_notice_candidate_generation import Model


@pytest.fixture
def stored_setup(setup):
    kwargs, connection, *rest = setup
    return kwargs, connection, rest


def publish(stored_setup, **patch):
    kwargs, _, _ = stored_setup
    return generate_and_store_notice_candidates(**(kwargs | patch))


def restore(stored_setup, result, **patch):
    kwargs, _, _ = stored_setup
    return read_candidate_set(kwargs['open_connection'], owner_id=kwargs['owner_id'],
        set_id=result['id'], original_root=kwargs['original_root'], **patch)


def decide(stored_setup, result, **patch):
    kwargs, _, _ = stored_setup
    item = result['candidates'][0]
    args = dict(owner_id=kwargs['owner_id'], set_id=result['id'], candidate_id=item['id'],
                expected_decision_revision=0, original_root=kwargs['original_root'],
                decision={'action': 'create_case', 'title': '人工核对标题',
                          'source_refs': item['candidate']['source_refs']})
    return save_candidate_decision(kwargs['open_connection'], **(args | patch))


def counts(connection):
    return {table: connection.execute(f'SELECT COUNT(*) FROM {table}').fetchone()[0]
            for table in ('cases', 'tasks', 'evidence', 'documents', 'document_lines',
                          'notice_candidate_sets', 'notice_candidates')}


def test_complete_set_restores_with_real_refs_and_no_formal_writes(stored_setup):
    kwargs, connection, _ = stored_setup
    before = counts(connection)
    result = publish(stored_setup)
    assert result['persisted'] and result['analysis_version'] == 1
    assert not result['review_required'] and len(result['candidates']) == 2
    assert restore(stored_setup, result) == result
    raw = connection.execute('SELECT source_snapshot_json FROM notice_candidate_sets').fetchone()[0]
    assert hashlib.sha256(raw.encode()).hexdigest() == result['snapshot_sha256']
    assert result['source_snapshot']['selected_source_ids'] == list(kwargs['source_ids'])
    for item in result['candidates']:
        candidate = item['candidate']
        assert item['decision'] is None and item['decision_revision'] == 0
        assert candidate['eligibility'] == 'UNKNOWN'
        assert 'USER_REVIEW_REQUIRED' in candidate['review_reasons']
        ref = candidate['source_refs'][0]
        entry = result['source_snapshot']['refs'][ref]
        assert entry['kind'] == 'document_line' and entry['line_id']
        assert candidate['analysis']['tasks'][0]['evidence_ids'] == [ref]
        assert set(candidate['analysis']['tasks'][0]['evidence_quotes']) == {ref}
        assert 'block:rf014-' not in json.dumps(candidate)
        assert candidate['quoted_sources'][0]['source_ref'] == ref
    after = counts(connection)
    assert after == before | {'notice_candidate_sets': 1, 'notice_candidates': 2}


def test_repeat_analysis_versions_do_not_append_or_overwrite(stored_setup):
    first = publish(stored_setup)
    second = publish(stored_setup)
    assert second['analysis_version'] == 2 and second['id'] != first['id']
    assert second['snapshot_sha256'] == first['snapshot_sha256']
    assert not ({item['id'] for item in first['candidates']} & {item['id'] for item in second['candidates']})
    historical = restore(stored_setup, first)
    assert historical['candidates'] == first['candidates']
    assert historical['review_reasons'] == ['CANDIDATE_SET_SUPERSEDED']
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_STALE$'):
        decide(stored_setup, first)


def test_draft_decision_cas_preserves_original_and_ignore_creates_nothing(stored_setup):
    _, connection, _ = stored_setup
    result = publish(stored_setup)
    before = counts(connection)
    decision = decide(stored_setup, result)
    assert decision['decision_revision'] == 1
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_DECISION_STALE$'):
        decide(stored_setup, result)
    saved = restore(stored_setup, result)['candidates'][0]
    assert saved['candidate'] == result['candidates'][0]['candidate']
    assert saved['decision']['title'] == '人工核对标题'
    ignored = decide(stored_setup, result, expected_decision_revision=1,
                     decision={'action': 'ignore', 'title': '暂不办理', 'source_refs': []})
    assert ignored['decision_revision'] == 2
    assert counts(connection) == before


@pytest.mark.parametrize('decision', [
    {'action': 'execute'},
    {'action': 'create_case', 'title': ' ', 'source_refs': ['x']},
    {'action': 'create_case', 'title': 'x', 'source_refs': []},
    {'action': 'link_case', 'title': 'x', 'source_refs': ['x']},
    {'action': 'ignore', 'title': 'x', 'source_refs': ['x']},
    {'action': 'ignore', 'title': 'x', 'source_refs': [], 'eligibility': 'TRUE'},
])
def test_invalid_decisions_zero_writes(stored_setup, decision):
    _, connection, _ = stored_setup
    result = publish(stored_setup)
    before = list(connection.iterdump())
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_DECISION_INVALID$'):
        decide(stored_setup, result, decision=decision)
    assert list(connection.iterdump()) == before


def test_wrong_candidate_ref_is_not_authorized_by_same_set(stored_setup):
    result = publish(stored_setup)
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_SOURCE_INVALID$'):
        decide(stored_setup, result, decision={'action': 'create_case', 'title': 'x',
            'source_refs': result['candidates'][1]['candidate']['source_refs']})


def test_owner_bound_reads_writes_and_generation(stored_setup):
    kwargs, connection, _ = stored_setup
    result = publish(stored_setup)
    before = list(connection.iterdump())
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_SET_NOT_FOUND$'):
        read_candidate_set(kwargs['open_connection'], owner_id='foreign-owner', set_id=result['id'],
                           original_root=kwargs['original_root'])
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_SET_NOT_FOUND$'):
        decide(stored_setup, result, owner_id='foreign-owner')
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_NOT_FOUND$'):
        decide(stored_setup, result, candidate_id='missing')
    with pytest.raises(SourceSnapshotError, match='^BATCH_NOT_FOUND$'):
        publish(stored_setup, owner_id='foreign-owner')
    assert list(connection.iterdump()) == before


@pytest.mark.parametrize('mutation', ['line', 'revision', 'file', 'missing_file', 'missing_source'])
def test_source_changes_keep_history_but_reject_drafts(stored_setup, mutation):
    kwargs, connection, _ = stored_setup
    result = publish(stored_setup)
    document = connection.execute('SELECT id FROM documents').fetchone()[0]
    if mutation == 'line':
        connection.execute("UPDATE document_lines SET text='新内容'")
    elif mutation == 'revision':
        connection.execute('UPDATE import_batches SET revision=revision+1 WHERE id=?', (kwargs['batch_id'],))
    elif mutation == 'file':
        content_path(kwargs['original_root'], kwargs['owner_id'], document).write_bytes(b'tampered')
    elif mutation == 'missing_file':
        content_path(kwargs['original_root'], kwargs['owner_id'], document).unlink()
    else:
        connection.execute('DELETE FROM source_documents')
        connection.execute('DELETE FROM import_sources')
    connection.commit()
    historical = restore(stored_setup, result)
    assert historical['candidates'] == result['candidates']
    assert 'CANDIDATE_SOURCE_STALE' in historical['review_reasons']
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_STALE$'):
        decide(stored_setup, result)


@pytest.mark.parametrize('mutation', ['source', 'revision', 'file'])
def test_publication_rechecks_inside_write_lock(stored_setup, mutation):
    kwargs, connection, _ = stored_setup
    count = 0

    @contextmanager
    def race():
        nonlocal count
        count += 1
        if count == 3:  # after the preview's final read, before publication
            if mutation == 'source':
                connection.execute("UPDATE document_lines SET text='changed'")
            elif mutation == 'revision':
                connection.execute('UPDATE import_batches SET revision=revision+1 WHERE id=?', (kwargs['batch_id'],))
            else:
                document = connection.execute('SELECT id FROM documents').fetchone()[0]
                content_path(kwargs['original_root'], kwargs['owner_id'], document).write_bytes(b'changed')
            connection.commit()
        yield connection

    with pytest.raises((CandidateValidationError, SourceSnapshotError)):
        publish(stored_setup, open_connection=race)
    assert connection.execute('SELECT count(*) FROM notice_candidate_sets').fetchone()[0] == 0
    assert not connection.in_transaction


def test_partial_insert_fault_rolls_back_whole_set(stored_setup):
    _, connection, _ = stored_setup
    connection.execute("CREATE TRIGGER fail_second BEFORE INSERT ON notice_candidates "
        "WHEN (SELECT count(*) FROM notice_candidates)=1 BEGIN SELECT RAISE(ABORT,'injected'); END")
    connection.commit()
    with pytest.raises(sqlite3.IntegrityError, match='injected'):
        publish(stored_setup)
    assert connection.execute('SELECT count(*) FROM notice_candidate_sets').fetchone()[0] == 0
    assert connection.execute('SELECT count(*) FROM notice_candidates').fetchone()[0] == 0
    assert not connection.in_transaction


def test_cancel_and_generation_failure_never_publish(stored_setup):
    _, connection, _ = stored_setup
    before = list(connection.iterdump())
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_CONSENT_REQUIRED$'):
        publish(stored_setup, consent=False)

    def fail(*args):
        raise TimeoutError()
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_DEADLINE_EXCEEDED$'):
        publish(stored_setup, complete=fail)
    assert list(connection.iterdump()) == before


def test_failed_selected_source_cannot_reuse_old_extracted_text(stored_setup):
    _, connection, _ = stored_setup
    connection.execute("UPDATE import_sources SET status='failed'")
    connection.commit()
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_SOURCE_UNAVAILABLE$'):
        publish(stored_setup)
    assert counts(connection)['notice_candidate_sets'] == 0


def test_empty_set_and_legacy_text_do_not_fabricate_lines(stored_setup):
    kwargs, connection, rest = stored_setup
    # A real text import has no acquired Document and must remain source_text.
    connection.execute('DELETE FROM source_documents')
    connection.execute("UPDATE import_sources SET kind='text',metadata_json='{}',extracted_text='请申请奖学金。'")
    connection.commit()
    result = publish(stored_setup)
    entry = next(iter(result['source_snapshot']['refs'].values()))
    assert entry['kind'] == 'source_text' and entry['line_id'] is None
    assert entry['document_id'] is None and entry['document_sha256'] is None
    rest[2].partition = {'requires_course_context': False, 'candidates': []}
    empty = publish(stored_setup)
    assert empty['analysis_version'] == 2 and empty['candidates'] == []


def test_immutable_schema_rejects_snapshot_changes_and_revision_jumps(stored_setup):
    _, connection, _ = stored_setup
    result = publish(stored_setup)
    for sql in ("UPDATE notice_candidate_sets SET batch_revision=2",
                "UPDATE notice_candidates SET candidate_json='{}'",
                "UPDATE notice_candidates SET decision_revision=2,decision_json='{}'"):
        with pytest.raises(sqlite3.IntegrityError):
            connection.execute(sql)
        connection.rollback()
    assert restore(stored_setup, result) == result


def test_payload_rollback_leaves_v20_data_and_ledger_unchanged(tmp_path, monkeypatch):
    from app import auth, bootstrap
    monkeypatch.setattr(auth, 'DB', tmp_path / 'payload-v20.sqlite')
    with monkeypatch.context() as legacy:
        legacy.setattr(bootstrap, 'apply_schema_upgrades', lambda connection: None)
        bootstrap.database()
    with closing(auth.conn()) as connection:
        _assert_payload_rollback(connection)


def _assert_payload_rollback(connection):
    before = list(connection.iterdump())
    connection.execute('BEGIN IMMEDIATE')
    migration.apply(connection)
    connection.rollback()
    assert list(connection.iterdump()) == before
    # Repeat initialization is runner-owned: applying the payload is not IF NOT EXISTS.
    connection.execute('BEGIN IMMEDIATE')
    migration.apply(connection)
    connection.commit()
    assert connection.execute('PRAGMA foreign_key_check').fetchall() == []
    assert connection.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
    assert connection.execute('SELECT max(version) FROM schema_migrations').fetchone()[0] == 20


def test_migration_requires_transaction_and_fk_on(setup):
    _, connection, *_ = setup
    with pytest.raises(RuntimeError, match='active FK-on transaction'):
        migration.apply(connection)
    connection.execute('PRAGMA foreign_keys=OFF')
    connection.execute('BEGIN IMMEDIATE')
    try:
        with pytest.raises(RuntimeError, match='active FK-on transaction'):
            migration.apply(connection)
    finally:
        connection.rollback()
        connection.execute('PRAGMA foreign_keys=ON')


def test_payload_matches_reviewed_sql_and_stable_checksum():
    reviewed = Path(__file__).resolve().parents[2] / 'docs/development/shared-migration-review/21-candidate-storage.sql'
    assert migration.SQL == reviewed.read_text(encoding='utf-8')
    assert migration.CHECKSUM == hashlib.sha256(migration.SQL.encode('utf-8')).hexdigest()


def test_unselected_failed_source_keeps_status_and_legacy_batch_unchanged(stored_setup):
    kwargs, connection, _ = stored_setup
    connection.execute('INSERT INTO import_sources '
        '(id,owner_id,batch_id,kind,name,status,extracted_text,metadata_json,created_at,updated_at) '
        "VALUES('failed-source',?,?, 'url','failed','failed',NULL,'{}','now','now')",
        (kwargs['owner_id'], kwargs['batch_id']))
    connection.commit()
    before = {table: [tuple(row) for row in connection.execute(f'SELECT * FROM {table}')]
              for table in ('import_batches', 'import_sources', 'import_analysis_runs')}
    result = publish(stored_setup)
    failed = next(row for row in result['source_snapshot']['sources'] if row['source_id'] == 'failed-source')
    assert failed['status'] == 'failed'
    assert not any(row['source_id'] == 'failed-source' for row in result['source_snapshot']['refs'].values())
    assert before == {table: [tuple(row) for row in connection.execute(f'SELECT * FROM {table}')]
                      for table in before}


def test_reopen_and_competing_publishers_and_decisions(stored_setup, tmp_path):
    kwargs, connection, _ = stored_setup
    database = tmp_path / 'candidates.db'
    with sqlite3.connect(database) as target:
        connection.backup(target)

    @contextmanager
    def reopen():
        with closing(sqlite3.connect(database, timeout=10)) as current:
            current.row_factory = sqlite3.Row
            current.execute('PRAGMA foreign_keys=ON')
            yield current

    def publish_separately(_):
        return generate_and_store_notice_candidates(**(kwargs | {
            'open_connection': reopen, 'complete': lambda request, timeout: Model()(request)}))

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(publish_separately, range(2)))
    assert sorted(item['analysis_version'] for item in results) == [1, 2]
    newest = max(results, key=lambda item: item['analysis_version'])
    item = newest['candidates'][0]

    def race_decision(_):
        try:
            save_candidate_decision(reopen, owner_id=kwargs['owner_id'], set_id=newest['id'],
                candidate_id=item['id'], expected_decision_revision=0,
                decision={'action': 'ignore', 'title': '稍后处理', 'source_refs': []},
                original_root=kwargs['original_root'])
            return 'saved'
        except CandidateValidationError as exc:
            return exc.code

    with ThreadPoolExecutor(max_workers=2) as pool:
        outcomes = list(pool.map(race_decision, range(2)))
    assert sorted(outcomes) == ['CANDIDATE_DECISION_STALE', 'saved']
    restored = read_candidate_set(reopen, owner_id=kwargs['owner_id'], set_id=newest['id'],
                                  original_root=kwargs['original_root'])
    assert restored['candidates'][0]['decision_revision'] == 1
    with reopen() as current:
        assert current.execute('SELECT count(*) FROM notice_candidate_sets').fetchone()[0] == 2
        assert current.execute('PRAGMA foreign_key_check').fetchall() == []


def test_owner_cleanup_orders_candidates_before_batches(stored_setup):
    kwargs, connection, _ = stored_setup
    publish(stored_setup)
    from app.demo.reset import OWNER_TABLES, _table_exists
    # Follow the actual reset table list, on synthetic data only.
    with connection:
        for table in OWNER_TABLES:
            if _table_exists(connection, table):
                connection.execute(f'DELETE FROM {table} WHERE owner_id=?', (kwargs['owner_id'],))
    assert connection.execute('SELECT count(*) FROM notice_candidate_sets').fetchone()[0] == 0
    assert connection.execute('SELECT count(*) FROM import_batches').fetchone()[0] == 0


@pytest.mark.parametrize('text_source', [False, True])
def test_same_source_multiple_quotes_survive_restore_and_decision(stored_setup, text_source):
    if text_source:
        connection = stored_setup[1]
        connection.execute('DELETE FROM source_documents')
        connection.execute("UPDATE import_sources SET kind='text',metadata_json='{}',extracted_text='请填写奖学金申请表。'")
        connection.commit()
    model = Model({'requires_course_context': False, 'candidates': [{
        'title': '奖学金', 'source_refs': [
            {'ref': 'block:input-1-1', 'quote': '填写'},
            {'ref': 'block:input-1-1', 'quote': '申请表'}]}]})

    def complete(request, timeout):
        payload = json.loads(model(request))
        if request.phase == 'content':
            blocks = json.loads(request.user)['blocks']
            evidence = {'evidence_ids': [block['id'] for block in blocks],
                        'evidence_quotes': {block['id']: block['text'] for block in blocks}}
            payload['tasks'][0].update(deepcopy(evidence))
            payload['unsupported_conditions'] = [{'value': blocks[0]['id'], **deepcopy(evidence)}]
        return json.dumps(payload, ensure_ascii=False)

    result = publish(stored_setup, complete=complete)
    candidate = result['candidates'][0]['candidate']
    stable, = candidate['source_refs']
    assert stable in result['source_snapshot']['refs']
    assert candidate['quoted_sources'] == [
        {'source_ref': stable, 'quote': '填写'}, {'source_ref': stable, 'quote': '申请表'}]
    aliases = {entry['local_ref']: candidate['quoted_sources'][entry['source_ref_index']]
               for entry in candidate['content_refs']}
    assert len(aliases) == 2
    for entry in [candidate['analysis']['tasks'][0], candidate['analysis']['unsupported_conditions'][0]]:
        assert set(entry['evidence_ids']) == set(aliases)
        assert entry['evidence_quotes'] == {alias: quote['quote'] for alias, quote in aliases.items()}
    assert restore(stored_setup, result) == result
    assert decide(stored_setup, result)['decision']['source_refs'] == [stable]
    assert restore(stored_setup, result)['candidates'][0]['candidate'] == candidate


def test_identical_source_quotes_are_rejected_without_writes(stored_setup):
    model = Model({'requires_course_context': False, 'candidates': [{
        'title': '奖学金', 'source_refs': [
            {'ref': 'block:input-1-1', 'quote': '填写'},
            {'ref': 'block:input-1-1', 'quote': '填写'}]}]})
    before = list(stored_setup[1].iterdump())
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_REFERENCE_DUPLICATE$'):
        publish(stored_setup, complete=lambda request, timeout: model(request))
    assert list(stored_setup[1].iterdump()) == before


def test_reference_conversion_preserves_text_equal_to_a_local_alias(stored_setup):
    model = Model()
    content_aliases = []

    def complete(request, timeout):
        payload = json.loads(model(request))
        if request.phase == 'content':
            alias = json.loads(request.user)['blocks'][0]['id']
            content_aliases.append(alias)
            payload['title'] = alias
            payload['summary'] = alias
            payload['tasks'][0]['title'] = alias
        return json.dumps(payload, ensure_ascii=False)

    result = publish(stored_setup, complete=complete)
    assert len(content_aliases) == len(result['candidates']) == 2
    assert {item['candidate']['analysis']['title'] for item in result['candidates']} == set(content_aliases)
    for item in result['candidates']:
        candidate = item['candidate']
        analysis = candidate['analysis']
        alias = analysis['title']
        assert analysis['summary'] == alias
        assert analysis['tasks'][0]['title'] == alias
        stable_ref = candidate['source_refs'][0]
        assert analysis['tasks'][0]['evidence_ids'] == [stable_ref]
        assert set(analysis['tasks'][0]['evidence_quotes']) == {stable_ref}
    assert restore(stored_setup, result) == result


def test_unsupported_condition_refs_survive_publication_and_restore(stored_setup):
    model = Model()
    expected = []

    def complete(request, timeout):
        payload = json.loads(model(request))
        if request.phase == 'content':
            block = json.loads(request.user)['blocks'][0]
            expected.append((block['id'], block['text']))
            payload['unsupported_conditions'] = [{
                'value': block['id'], 'inferred': False,
                'evidence_ids': [block['id']],
                'evidence_quotes': {block['id']: block['text']},
            }]
        return json.dumps(payload, ensure_ascii=False)

    result = publish(stored_setup, complete=complete)
    assert len(expected) == len(result['candidates']) == 2
    by_alias = dict(expected)
    for item in result['candidates']:
        candidate = item['candidate']
        condition = candidate['analysis']['unsupported_conditions'][0]
        stable = candidate['source_refs'][0]
        assert condition['value'] in by_alias
        assert condition['evidence_ids'] == [stable]
        assert condition['evidence_quotes'] == {stable: by_alias[condition['value']]}
        assert stable in result['source_snapshot']['refs']
        assert candidate['eligibility'] == 'UNKNOWN'
    assert restore(stored_setup, result) == result


@pytest.mark.parametrize('shared_source', [False, True])
def test_reference_conversion_covers_nested_rules_semantics_and_dates_without_changing_values(shared_source):
    alias, stable = 'block:rf014-example', 'src:stable'
    evidence = {'evidence_ids': [alias], 'evidence_quotes': {alias: alias}}
    leaf = {'op': 'eq', 'field': 'profile.major', 'value': alias, 'evidence': [alias]}
    analysis = {
        'title': alias, 'summary': alias, 'questions': [alias], 'review_reasons': [alias],
        'rules': [{'label': alias, **deepcopy(evidence), 'ast': {
            'op': 'and', 'evidence': [alias], 'args': [leaf, {
                'op': 'not', 'args': [deepcopy(leaf)]}]}}],
        'materials': [{'title': alias, **deepcopy(evidence)}],
        'tasks': [{'title': alias, **deepcopy(evidence)}],
        'audience': {'value': alias, **deepcopy(evidence)},
        'submission': {'value': alias, **deepcopy(evidence)},
        'external_references': [{'value': alias, **deepcopy(evidence)}],
    }
    item = {'preview_id': 'one', 'kind': 'case', 'title': alias, 'course_id': None,
            'source_refs': [{'source_id': 'source', 'document_id': 'document',
                             'document_revision': 1, 'line_id': 'line', 'quote': alias}],
            'content_refs': [{'local_ref': alias, 'source_ref_index': 0}],
            'analysis': analysis, 'dates': [{'id': 'date:one', 'quote': alias,
                                            'evidence_ids': [alias]}], 'review_reasons': [alias]}
    snapshot = {'refs': {stable: {'source_id': 'source', 'document_id': 'document',
                                'document_revision': 1, 'line_id': 'line'}}}
    if shared_source:
        item['source_refs'].append(item['source_refs'][0] | {'quote': 'another quote'})
        item['content_refs'].append({'local_ref': 'block:other', 'source_ref_index': 1})
    before = deepcopy(item)
    result = _candidate(item, snapshot)
    reference = alias if shared_source else stable
    expected = deepcopy(before)
    expected_analysis = expected['analysis']
    entries = [*expected_analysis['rules'], *expected_analysis['materials'],
               *expected_analysis['tasks'], expected_analysis['audience'],
               expected_analysis['submission'], *expected_analysis['external_references']]
    for entry in entries:
        entry['evidence_ids'] = [reference]
        entry['evidence_quotes'] = {reference: alias}
    ast = expected_analysis['rules'][0]['ast']
    ast['evidence'] = ast['args'][0]['evidence'] = ast['args'][1]['args'][0]['evidence'] = [reference]
    assert result['analysis'] == expected_analysis
    assert result['dates'] == [{'id': 'date:one', 'quote': alias, 'evidence_ids': [reference]}]
    assert result['quoted_sources'] == [{'source_ref': stable, 'quote': ref['quote']}
                                       for ref in item['source_refs']]
    if shared_source:
        assert result['content_refs'] == item['content_refs']
    assert result['title'] == alias and result['review_reasons'] == [alias]
    assert item == before


def latest(stored_setup, **patch):
    kwargs, _, _ = stored_setup
    return read_latest_candidate_set(kwargs['open_connection'], **(dict(
        owner_id=kwargs['owner_id'], batch_id=kwargs['batch_id'],
        original_root=kwargs['original_root']) | patch))


def test_latest_distinguishes_empty_batch_without_model_or_writes(stored_setup):
    _, connection, rest = stored_setup
    before = list(connection.iterdump())
    assert latest(stored_setup) is None
    assert rest[2].requests == []
    assert list(connection.iterdump()) == before


@pytest.mark.parametrize('patch', [{'owner_id': 'foreign-owner'}, {'batch_id': 'missing'}])
@pytest.mark.parametrize('has_saved_set', [False, True])
def test_latest_batch_authorization_before_disclosing_results(stored_setup, patch, has_saved_set):
    if has_saved_set:
        publish(stored_setup)
    _, connection, _ = stored_setup
    before = list(connection.iterdump())
    with pytest.raises(SourceSnapshotError, match='^BATCH_NOT_FOUND$'):
        latest(stored_setup, **patch)
    assert list(connection.iterdump()) == before


def test_latest_recovers_saved_decisions_and_newest_version(stored_setup):
    first = publish(stored_setup)
    decide(stored_setup, first)
    assert latest(stored_setup) == restore(stored_setup, first)
    second = publish(stored_setup)
    _, connection, rest = stored_setup
    calls = len(rest[2].requests)
    before = list(connection.iterdump())
    assert latest(stored_setup) == second
    assert latest(stored_setup)['candidates'][0]['decision'] is None
    assert len(rest[2].requests) == calls
    assert list(connection.iterdump()) == before


def test_latest_does_not_hide_stale_set_or_fall_back(stored_setup):
    publish(stored_setup)
    newest = publish(stored_setup)
    kwargs, connection, _ = stored_setup
    connection.execute('UPDATE import_batches SET revision=revision+1 WHERE id=?', (kwargs['batch_id'],))
    connection.commit()
    result = latest(stored_setup)
    assert result['id'] == newest['id']
    assert result['review_required']
    assert 'CANDIDATE_SOURCE_STALE' in result['review_reasons']


def test_latest_preserves_outer_transaction(stored_setup):
    saved = publish(stored_setup)
    _, connection, _ = stored_setup
    connection.execute('BEGIN')
    connection.execute('UPDATE notice_candidates SET decision_revision=1,decision_json=? WHERE id=?',
        ('{"action":"ignore","title":"manual","source_refs":[]}', saved['candidates'][0]['id']))
    assert latest(stored_setup)['candidates'][0]['decision_revision'] == 1
    assert connection.in_transaction
    connection.rollback()
    assert latest(stored_setup)['candidates'][0]['decision_revision'] == 0


def test_latest_empty_analysis_is_not_unsaved_or_previous_nonempty_result(stored_setup):
    previous = publish(stored_setup)
    decide(stored_setup, previous)
    model = Model({'requires_course_context': False, 'candidates': []})
    empty = publish(stored_setup, complete=lambda request, timeout: model(request))
    _, connection, _ = stored_setup
    calls = len(model.requests)
    before = list(connection.iterdump())
    restored = latest(stored_setup)
    assert restored == empty
    assert restored['id'] != previous['id']
    assert restored['candidates'] == []
    assert not restored['review_required']
    assert len(model.requests) == calls
    assert list(connection.iterdump()) == before


@pytest.mark.parametrize('outer_transaction', [False, True])
def test_latest_releases_read_view_on_error_without_ending_outer_transaction(
        stored_setup, monkeypatch, outer_transaction):
    from app.services import notice_candidate_storage as storage

    saved = publish(stored_setup)
    _, connection, _ = stored_setup
    if outer_transaction:
        connection.execute('BEGIN')
        connection.execute('UPDATE notice_candidates SET decision_revision=1,decision_json=? WHERE id=?',
            ('{"action":"ignore","title":"manual","source_refs":[]}', saved['candidates'][0]['id']))
    before = list(connection.iterdump())

    def fail(*args):
        raise RuntimeError('injected read failure')

    with monkeypatch.context() as patch:
        patch.setattr(storage, '_state', fail)
        with pytest.raises(RuntimeError, match='injected read failure'):
            latest(stored_setup)
    assert connection.in_transaction == outer_transaction
    assert list(connection.iterdump()) == before
    with pytest.raises(sqlite3.OperationalError, match='no such savepoint'):
        connection.execute('RELEASE SAVEPOINT notice_candidate_latest_read')
    if outer_transaction:
        connection.rollback()
    assert latest(stored_setup)['candidates'][0]['decision_revision'] == 0


def test_latest_keeps_selection_state_and_decisions_in_one_read_view(stored_setup, tmp_path, monkeypatch):
    from app.services import notice_candidate_storage as storage

    first = publish(stored_setup)
    kwargs, connection, _ = stored_setup
    database = tmp_path / 'latest-read-view.sqlite'
    with closing(sqlite3.connect(database)) as target:
        connection.backup(target)
        assert target.execute('PRAGMA journal_mode=WAL').fetchone()[0] == 'wal'

    @contextmanager
    def reopen():
        with closing(sqlite3.connect(database, timeout=10)) as current:
            current.row_factory = sqlite3.Row
            current.execute('PRAGMA foreign_keys=ON')
            yield current

    original_read = storage._read_candidate_set
    published = []

    def publish_after_selection(current, owner, set_id, root):
        # A separate writer changes the draft and publishes a new version after
        # latest selection, while the reader's WAL snapshot must stay unchanged.
        if not published:
            published.append(None)
            save_candidate_decision(reopen, owner_id=owner, set_id=first['id'],
                candidate_id=first['candidates'][0]['id'], expected_decision_revision=0,
                original_root=root, decision={'action': 'ignore', 'title': '稍后处理', 'source_refs': []})
            published[0] = generate_and_store_notice_candidates(**(kwargs | {'open_connection': reopen}))
        return original_read(current, owner, set_id, root)

    with monkeypatch.context() as patch:
        patch.setattr(storage, '_read_candidate_set', publish_after_selection)
        restored = read_latest_candidate_set(reopen, owner_id=kwargs['owner_id'],
            batch_id=kwargs['batch_id'], original_root=kwargs['original_root'])
    assert restored == first
    assert restored['candidates'][0]['decision_revision'] == 0
    fresh = read_latest_candidate_set(reopen, owner_id=kwargs['owner_id'],
        batch_id=kwargs['batch_id'], original_root=kwargs['original_root'])
    assert fresh == published[0]
    assert fresh['analysis_version'] == first['analysis_version'] + 1
