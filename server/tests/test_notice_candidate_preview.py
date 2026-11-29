"""Internal orchestration with synthetic generators; no external API calls."""
from copy import deepcopy
from dataclasses import asdict
import json

import pytest

from app.ai import AIUnavailable
from app.services.notice_candidate_preview import coordinate_candidate_preview
from app.services.notice_candidate_validation import CandidateValidationError
from app.services.notice_source_snapshot import SourceSnapshotError
from test_notice_candidate_validation import candidate, document_source


@pytest.fixture
def setup():
    source = document_source()
    snapshot = {'batch_id': 'batch-one', 'batch_revision': 2, 'sources': [source]}
    output = {'batch_id': 'batch-one', 'batch_revision': 2,
              'candidates': [candidate(source), candidate(source, 'second', line=1)]}
    return snapshot, output


def minimal_content(item, sources):
    return {'title': item.title, 'rules': [], 'materials': [], 'tasks': []}


def run(snapshot, output, **kwargs):
    return coordinate_candidate_preview(
        kwargs.get('reader', lambda: snapshot), kwargs.get('selection', ('source-one',)),
        kwargs.get('generate', lambda _: output), kwargs.get('content', minimal_content))


def test_two_items_use_separate_quotes_and_do_not_mutate_inputs(setup):
    snapshot, output = setup
    before = deepcopy(setup)
    seen = []
    def content(item, sources):
        seen.append(sources)
        return minimal_content(item, sources)
    result = run(snapshot, output, content=content)
    assert len(result) == 2 and setup == before
    assert seen[0][0].text == '请提交课程作业。'
    assert seen[1][0].text == '请填写奖学金申请表。'
    assert seen[0][0].local_ref != seen[1][0].local_ref
    assert all(item.content.eligibility == 'UNKNOWN' for item in result)


@pytest.mark.parametrize('origin', ['document_lines', 'legacy_text'])
def test_all_content_callback_arguments_exclude_text_outside_quote(setup, origin):
    snapshot, output = setup
    source = snapshot['sources'][0]
    original = 'PUBLIC QUOTE / PRIVATE OUTSIDE QUOTE'
    source['text'] = original
    if origin == 'legacy_text':
        source.update(text_origin=origin, document_ref=None, lines=[])
    else:
        source['lines'][0]['text'] = original
    output['candidates'] = [candidate(source)]
    output['candidates'][0]['source_refs'][0]['quote'] = 'PUBLIC QUOTE'
    seen = []
    def content(*args):
        item, sources = args
        serialized = json.dumps([asdict(item), [asdict(row) for row in sources]],
                                default=lambda value: value.model_dump())
        assert 'PUBLIC QUOTE' in serialized
        assert 'PRIVATE OUTSIDE QUOTE' not in serialized
        assert not hasattr(item, '_source_texts')
        seen.append(serialized)
        return minimal_content(item, sources)
    result = run(snapshot, output, content=content)
    assert len(seen) == 1 and len(result) == 1
    assert result[0].candidate._source_texts == (original,)


@pytest.mark.parametrize('field', ['text', 'line', 'parent', 'original', 'revision', 'hash', 'removed'])
def test_same_batch_revision_source_changes_discard_entire_result(setup, field):
    snapshot, output = setup
    def content(item, sources):
        source = snapshot['sources'][0] if snapshot['sources'] else None
        if field == 'text': source['text'] = 'changed'
        elif field == 'line': source['lines'][0]['text'] = 'changed'
        elif field == 'parent': source['parent_reference_state'] = 'missing'
        elif field == 'original': source['original']['state'] = 'missing'
        elif field == 'revision': source['document_ref']['revision'] = 2
        elif field == 'hash': source['content_hash'] = 'f' * 64
        elif field == 'removed': snapshot['sources'] = []
        return minimal_content(item, sources)
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_SOURCE_STALE$'):
        run(snapshot, output, content=content)


def test_generator_cannot_mutate_validation_snapshot(setup):
    snapshot, output = setup
    def generate(selected):
        selected['sources'][0]['lines'][0]['text'] = 'fabricated'
        output['candidates'][0]['source_refs'][0]['quote'] = 'fabricated'
        return output
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_QUOTE_INVALID$'):
        run(snapshot, output, generate=generate)
    assert snapshot['sources'][0]['lines'][0]['text'] != 'fabricated'


def test_unselected_source_is_not_exposed_or_accepted(setup):
    snapshot, output = setup
    other = deepcopy(snapshot['sources'][0]); other['source_id'] = 'unselected'
    snapshot['sources'].append(other)
    def generate(selected):
        assert [item['source_id'] for item in selected['sources']] == ['source-one']
        output['candidates'][0] = candidate(other)
        return output
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_SOURCE_INVALID$'):
        run(snapshot, output, generate=generate)


@pytest.mark.parametrize('selection', [(), [], ('missing',), ('source-one', 'source-one'), ('',), (1,)])
def test_invalid_selection_never_calls_generator(setup, selection):
    snapshot, output = setup
    def forbidden(_): pytest.fail('generator must not run')
    with pytest.raises(CandidateValidationError):
        run(snapshot, output, selection=selection, generate=forbidden)


def test_unavailable_selected_source_rejected_even_if_output_is_empty(setup):
    snapshot, output = setup
    snapshot['sources'][0]['extraction']['state'] = 'failed'
    def forbidden(_): pytest.fail('generator must not run')
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_SOURCE_UNAVAILABLE$'):
        run(snapshot, output, generate=forbidden)


def test_empty_output_still_rechecks_source(setup):
    snapshot, output = setup
    calls = []
    output['candidates'] = []
    def reader():
        calls.append(1)
        return snapshot
    assert run(snapshot, output, reader=reader) == () and len(calls) == 2
    def generate(_):
        snapshot['sources'][0]['text'] = 'changed'
        return output
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_SOURCE_STALE$'):
        run(snapshot, output, generate=generate)


@pytest.mark.parametrize('stage', ['generation', 'content'])
@pytest.mark.parametrize('error', [AIUnavailable('private failure'), TimeoutError('private timeout')])
def test_provider_failure_is_safe_and_never_retried(setup, stage, error):
    snapshot, output = setup
    calls = []
    def fail(*args):
        calls.append(1)
        raise error
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_ANALYSIS_UNAVAILABLE$'):
        run(snapshot, output, **{('generate' if stage == 'generation' else 'content'): fail})
    assert len(calls) == 1


def test_bad_second_content_returns_no_partial_result(setup):
    snapshot, output = setup
    def content(item, sources):
        return minimal_content(item, sources) if item.candidate_id != 'second' else {'unknown': True}
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_CONTENT_INVALID$'):
        run(snapshot, output, content=content)


def test_reader_authorization_failure_stops_before_generation(setup):
    snapshot, output = setup
    def reader(): raise SourceSnapshotError('BATCH_NOT_FOUND')
    def forbidden(_): pytest.fail('generator must not run')
    with pytest.raises(SourceSnapshotError, match='^BATCH_NOT_FOUND$'):
        run(snapshot, output, reader=reader, generate=forbidden)


def test_course_candidate_remains_unavailable(setup):
    snapshot, output = setup
    output['candidates'][0].update(kind='task', course_id='course-one')
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_TARGET_INVALID$'):
        run(snapshot, output)


def test_authorized_database_reader_releases_transaction_and_never_writes():
    from app.auth import conn
    from app.services.documents import document_root
    from app.services.notice_source_snapshot import read_source_snapshot
    from helpers import account, client, head

    user = account('preview-coordinator@example.com')
    other = account('preview-coordinator-other@example.com')
    batch = client.post('/api/v1/import-batches', headers=head(user), json={}).json()['data']['id']
    response = client.post(f'/api/v1/import-batches/{batch}/sources/files', headers=head(user),
                          data={'consent': 'true'},
                          files={'files': ('notice.txt', '请提交申请表。'.encode(), 'text/plain')})
    assert response.status_code == 200
    connection = conn()
    revision = connection.execute('SELECT revision FROM import_batches WHERE id=?', (batch,)).fetchone()[0]
    before = list(connection.iterdump())
    def reader(owner=user):
        return read_source_snapshot(connection, owner['user']['id'], batch, revision,
                                    original_root=document_root())
    source_id = reader()['sources'][0]['source_id']
    def generate(selected):
        assert not connection.in_transaction
        return {'batch_id': batch, 'batch_revision': revision,
                'candidates': [candidate(selected['sources'][0])]}
    def content(item, sources):
        assert not connection.in_transaction
        return minimal_content(item, sources)
    result = coordinate_candidate_preview(reader, (source_id,), generate, content)
    assert len(result) == 1
    with pytest.raises(SourceSnapshotError, match='^BATCH_NOT_FOUND$'):
        coordinate_candidate_preview(lambda: reader(other), (source_id,), generate, content)
    assert list(connection.iterdump()) == before
