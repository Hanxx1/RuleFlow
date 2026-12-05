"""RF-014 model adapter with synthetic JSON responses, no external transport."""
from copy import deepcopy
import json

import pytest

from app.ai import AIUnavailable
from app.services.notice_candidate_generation import GenerationRequest, generate_candidate_preview
from app.services.notice_candidate_validation import CandidateValidationError
from test_notice_candidate_validation import document_source


@pytest.fixture
def snapshot():
    return {'batch_id': 'private-batch-id', 'batch_revision': 2,
            'sources': [document_source()]}


class Model:
    def __init__(self, partition=None):
        self.requests = []
        self.partition = partition

    def __call__(self, request):
        assert isinstance(request, GenerationRequest)
        self.requests.append(request)
        blocks = json.loads(request.user)['blocks']
        if request.phase == 'partition':
            return json.dumps(self.partition if self.partition is not None else {
                'requires_course_context': False,
                'candidates': [{'title': f'事项{index}', 'source_refs': [
                    {'ref': row['ref'], 'quote': row['text']}]} for index, row in enumerate(blocks)]
            }, ensure_ascii=False)
        return json.dumps({'title': '待核对事项', 'rules': [], 'materials': [],
                           'tasks': [{'title': '准备材料', 'origin': 'suggestion',
                                      'evidence_ids': [blocks[0]['id']],
                                      'evidence_quotes': {blocks[0]['id']: blocks[0]['text']}}]},
                          ensure_ascii=False)


def run(snapshot, model=None, **kwargs):
    return generate_candidate_preview(lambda: snapshot, ('source-one',), model or Model(),
                                      consent=kwargs.pop('consent', True), **kwargs)


def test_two_stage_generation_maps_only_trusted_references_and_preserves_inputs(snapshot):
    model = Model(); before = deepcopy(snapshot)
    results = run(snapshot, model)
    assert len(results) == 2 and snapshot == before
    assert [item.phase for item in model.requests] == ['partition', 'content', 'content']
    assert results[0].candidate.source_refs[0].source_id == 'source-one'
    assert results[0].candidate.source_refs[0].line_id == 'line-0'
    assert results[1].candidate.source_refs[0].line_id == 'line-1'
    assert all(item.content.eligibility == 'UNKNOWN' for item in results)
    assert '请填写奖学金申请表。' not in model.requests[1].user
    assert '请提交课程作业。' not in model.requests[2].user
    for request in model.requests:
        assert all(secret not in request.user for secret in [
            'source-one', 'private-batch-id', 'document-one', 'line-0',
            snapshot['sources'][0]['content_hash']])


@pytest.mark.parametrize('consent', [False, None, 1, 'true'])
def test_consent_is_strict_and_precedes_all_reads(consent):
    def forbidden(*args): pytest.fail('must not read or generate')
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_CONSENT_REQUIRED$'):
        generate_candidate_preview(forbidden, ('source-one',), forbidden, consent=consent)


@pytest.mark.parametrize('limit', [0, 22, True, 1.5, '6'])
def test_invalid_call_limit_is_rejected_before_work(snapshot, limit):
    def forbidden(*args): pytest.fail('must not generate')
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_CALL_LIMIT_INVALID$'):
        run(snapshot, forbidden, max_calls=limit)


def test_remaining_call_limit_is_checked_before_any_content_requests(snapshot):
    model = Model()
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_CALL_LIMIT$'):
        run(snapshot, model, max_calls=2)
    assert len(model.requests) == 1


def test_empty_output_uses_one_call_and_remains_empty(snapshot):
    model = Model({'requires_course_context': False, 'candidates': []})
    assert run(snapshot, model, max_calls=1) == () and len(model.requests) == 1


def test_call_counters_are_per_invocation(snapshot):
    model = Model()
    assert len(run(snapshot, model, max_calls=3)) == 2
    assert len(run(snapshot, model, max_calls=3)) == 2
    assert len(model.requests) == 6


@pytest.mark.parametrize('extra', [
    {'owner_id': 'forged'}, {'case_id': 'forged'}, {'eligibility': 'TRUE'}, {'selected': True},
])
def test_model_cannot_supply_resource_or_confirmation_fields(snapshot, extra):
    payload = {'requires_course_context': False, 'candidates': [
        {'title': '申请', 'source_refs': [{'ref': 'block:input-1-1', 'quote': '请提交课程作业。'}], **extra}]}
    model = Model(payload)
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_OUTPUT_INVALID$'):
        run(snapshot, model)
    assert len(model.requests) == 1


@pytest.mark.parametrize('ref,quote', [
    ('source-one', '请提交课程作业。'), ('block:input-2-1', '请提交课程作业。'),
    ('block:input-1-1', '请填写奖学金申请表。'), ('block:input-1-1', '不存在的原文'),
    ('block:input-1-1', ' '),
])
def test_foreign_or_wrong_line_quote_is_rejected_before_content(snapshot, ref, quote):
    model = Model({'requires_course_context': False, 'candidates': [
        {'title': '申请', 'source_refs': [{'ref': ref, 'quote': quote}]}]})
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_QUOTE_INVALID$'):
        run(snapshot, model)
    assert len(model.requests) == 1


def test_course_context_does_not_silently_become_an_ordinary_case(snapshot):
    model = Model({'requires_course_context': True, 'candidates': []})
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_CAPABILITY_UNAVAILABLE$'):
        run(snapshot, model)
    assert len(model.requests) == 1


def test_personal_data_is_redacted_and_metadata_never_sent(snapshot):
    source = snapshot['sources'][0]
    source['lines'][0]['text'] = '请提交课程作业。联系邮箱 synthetic@example.invalid，学号：123456。'
    source['name'] = 'private-filename.txt'
    model = Model({'requires_course_context': False, 'candidates': [
        {'title': '申请', 'source_refs': [{'ref': 'block:input-1-1', 'quote': '请提交课程作业。'}]}]})
    assert len(run(snapshot, model)) == 1
    prompt = model.requests[0].user
    assert 'synthetic@example.invalid' not in prompt and '123456' not in prompt
    assert '[邮箱已遮盖]' in prompt and '[学号已遮盖]' in prompt
    assert 'private-filename.txt' not in prompt


@pytest.mark.parametrize('label,gap', [('姓名：', ''), ('名字：', '\r'), ('姓名：', '\n')],
                         ids=['name', 'crlf', 'blank-line'])
def test_split_name_is_redacted_while_ordinary_line_keeps_its_reference(snapshot, label, gap):
    source = snapshot['sources'][0]
    texts = [label + gap, '张小明', '请提交申请表。']
    source['lines'] = [{'line_id': f'line-{i}', 'document_id': 'document-one', 'text': text}
                       for i, text in enumerate(texts)]
    source['text'] = '\n'.join(texts)
    before = deepcopy(snapshot)
    model = Model({'requires_course_context': False, 'candidates': [
        {'title': '申请', 'source_refs': [{'ref': 'block:input-1-3', 'quote': texts[2]}]}]})
    results = run(snapshot, model)
    assert snapshot == before and len(results) == 1
    assert [request.phase for request in model.requests] == ['partition', 'content']
    for request in model.requests:
        assert '张小明' not in request.user
    blocks = json.loads(model.requests[0].user)['blocks']
    assert '[姓名已遮盖]' in blocks[0]['text']
    assert blocks[1]['text'] == '[姓名已遮盖]'
    assert blocks[2] == {'ref': 'block:input-1-3', 'text': texts[2]}
    assert results[0].candidate.source_refs[0].line_id == 'line-2'
    assert results[0].candidate.source_refs[0].quote == texts[2]
    assert json.loads(model.requests[1].user)['blocks'][0]['text'] == texts[2]


def test_unmappable_privacy_span_stops_before_callback(snapshot, monkeypatch):
    from app.services import notice_candidate_generation as generation

    monkeypatch.setattr(generation, 'analyze_privacy', lambda text: {
        'unsupported_types': [], 'offset_unit': 'unicode_code_point',
        'findings': [{'start': 0, 'end': len(text) + 1, 'original': text,
                      'redacted': '[已遮盖]'}],
    })
    model = Model()
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_PRIVACY_REVIEW_REQUIRED$'):
        run(snapshot, model)
    assert not model.requests


def test_redacted_placeholder_cannot_become_an_original_quote(snapshot):
    snapshot['sources'][0]['lines'][0]['text'] = '请提交申请表。synthetic@example.invalid'
    model = Model({'requires_course_context': False, 'candidates': [
        {'title': '申请', 'source_refs': [{'ref': 'block:input-1-1', 'quote': '[邮箱已遮盖]'}]}]})
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_QUOTE_INVALID$'):
        run(snapshot, model)
    assert len(model.requests) == 1


def test_sensitive_quote_cannot_be_requested_even_if_model_guesses_original(snapshot):
    snapshot['sources'][0]['lines'][0]['text'] = 'synthetic@example.invalid'
    model = Model({'requires_course_context': False, 'candidates': [
        {'title': '申请', 'source_refs': [{'ref': 'block:input-1-1', 'quote': 'synthetic@example.invalid'}]}]})
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_QUOTE_INVALID$'):
        run(snapshot, model)


def test_unrecognized_sensitive_number_blocks_before_generation(snapshot):
    snapshot['sources'][0]['lines'][0]['text'] = '待核对编号：1234567890'
    model = Model()
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_PRIVACY_REVIEW_REQUIRED$'):
        run(snapshot, model)
    assert not model.requests


@pytest.mark.parametrize('raw', ['not json', '[]', '{"private":"' + 'x' * 120001 + '"}', None],
                         ids=['invalid-json', 'array', 'oversized', 'non-string'])
def test_invalid_or_oversized_json_is_a_safe_error_without_retry(snapshot, raw):
    calls = []
    def complete(request): calls.append(request); return raw
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_OUTPUT_INVALID$'):
        run(snapshot, complete)
    assert len(calls) == 1


@pytest.mark.parametrize('phase', ['partition', 'content'])
def test_json_integer_limit_is_a_safe_output_error(snapshot, phase):
    import sys

    previous = sys.get_int_max_str_digits()
    calls, model = [], Model()
    def complete(request):
        calls.append(request)
        if request.phase == phase:
            return '{"number":' + '9' * 5000 + '}'
        return model(request)
    try:
        sys.set_int_max_str_digits(4300)
        with pytest.raises(CandidateValidationError, match='^CANDIDATE_OUTPUT_INVALID$'):
            run(snapshot, complete)
    finally:
        sys.set_int_max_str_digits(previous)
    assert len(calls) == (1 if phase == 'partition' else 2)


@pytest.mark.parametrize('kind', ['text', 'block_count'])
def test_oversized_input_is_rejected_without_silent_truncation(snapshot, kind):
    source = snapshot['sources'][0]
    if kind == 'text':
        source['lines'][0]['text'] = '字' * 80001
    else:
        source['lines'] = [{'line_id': f'line-{i}', 'document_id': 'document-one', 'text': '字'}
                           for i in range(401)]
    model = Model()
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_INPUT_LIMIT$'):
        run(snapshot, model)
    assert not model.requests


def test_source_change_during_generation_discards_valid_output(snapshot):
    model = Model()
    def complete(request):
        response = model(request)
        if request.phase == 'content':
            snapshot['sources'][0]['parent_reference_state'] = 'missing'
        return response
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_SOURCE_STALE$'):
        run(snapshot, complete)


@pytest.mark.parametrize('phase', ['partition', 'content'])
def test_transport_failure_is_safe_and_not_retried(snapshot, phase):
    model = Model(); calls = []
    def complete(request):
        calls.append(request)
        if request.phase == phase: raise AIUnavailable('private connection details')
        return model(request)
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_ANALYSIS_UNAVAILABLE$'):
        run(snapshot, complete)
    assert len(calls) == (1 if phase == 'partition' else 2)


def test_legacy_text_keeps_no_fabricated_document_location(snapshot):
    source = snapshot['sources'][0]
    source.update(text_origin='legacy_text', text='请提交申请表。', document_ref=None, lines=[])
    result = run(snapshot)
    assert len(result) == 1
    ref = result[0].candidate.source_refs[0]
    assert ref.document_id is None and ref.document_revision is None and ref.line_id is None
    assert 'SOURCE_LOCATION_UNAVAILABLE' in result[0].candidate.review_reasons


def test_real_owner_bound_reader_generation_and_database_zero_writes():
    from app.auth import conn
    from app.services.documents import document_root
    from app.services.notice_source_snapshot import read_source_snapshot, SourceSnapshotError
    from helpers import account, client, head

    user = account('generation-owner@example.com')
    other = account('generation-other@example.com')
    batch = client.post('/api/v1/import-batches', headers=head(user), json={}).json()['data']['id']
    uploaded = client.post(f'/api/v1/import-batches/{batch}/sources/files', headers=head(user),
                           data={'consent': 'true'}, files={'files': (
                               'notice.txt', '请填写奖学金申请表。'.encode(), 'text/plain')})
    assert uploaded.status_code == 200
    connection = conn()
    revision = connection.execute('SELECT revision FROM import_batches WHERE id=?', (batch,)).fetchone()[0]
    def reader(owner=user):
        return read_source_snapshot(connection, owner['user']['id'], batch, revision,
                                    original_root=document_root())
    selected = (reader()['sources'][0]['source_id'],)
    before = list(connection.iterdump())
    model = Model()
    def complete(request):
        assert not connection.in_transaction
        return model(request)
    result = generate_candidate_preview(reader, selected, complete, consent=True)
    assert len(result) == 1 and len(model.requests) == 2
    assert list(connection.iterdump()) == before
    rejected = Model()
    with pytest.raises(SourceSnapshotError, match='^BATCH_NOT_FOUND$'):
        generate_candidate_preview(lambda: reader(other), selected, rejected, consent=True)
    assert not rejected.requests


@pytest.mark.parametrize('text', [
    '联系电话：138\n00138000', '证件：1101011990\n01011234',
    '卡号：62220212\n34567890123', '学号：1234\n567890',
    '邮箱：synthetic@\nexample.invalid',
])
def test_ocr_split_identifier_rejected_without_model_call(text):
    from app.services.notice_candidate_generation import _private_rows
    with pytest.raises(CandidateValidationError) as error:
        _private_rows([(f'line-{i}', value) for i, value in enumerate(text.split('\n'))])
    assert error.value.code == 'CANDIDATE_PRIVACY_REVIEW_REQUIRED'


@pytest.mark.parametrize('text', [
    '2468135\n138\n00138000\n1357246',
    '1357246\n138001\n38000\n2468135',
    '2026123\n138\n00138000\n2027123',
])
def test_split_phone_between_numeric_lines_never_reaches_model(snapshot, text):
    source = snapshot['sources'][0]
    texts = text.split('\n')
    source['lines'] = [{'line_id': f'line-{i}', 'document_id': 'document-one', 'text': value}
                       for i, value in enumerate(texts)]
    source['text'] = text
    before, model = deepcopy(snapshot), Model()
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_PRIVACY_REVIEW_REQUIRED$'):
        run(snapshot, model)
    assert model.requests == [] and snapshot == before


@pytest.mark.parametrize('text', [
    '办理日期：2026-12-03\n2026-12-04',
    '2026-12-03\n2026-12-04\n2026-12-05',
    '2026\n12\n03',
])
def test_normal_dates_keep_original_rows_and_offsets(text):
    from app.services.notice_candidate_generation import _private_rows
    rows = [(f'line-{i}', value) for i, value in enumerate(text.split('\n'))]
    assert _private_rows(rows) == rows


@pytest.mark.parametrize('text', [
    '联系 synthetic@exam\nple.invalid',
    '邮箱 synthetic\n@\nexample\n.invalid',
])
def test_multiple_split_email_fragments_are_rejected(text):
    from app.services.notice_candidate_generation import _private_rows
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_PRIVACY_REVIEW_REQUIRED$'):
        _private_rows([(f'line-{i}', value) for i, value in enumerate(text.split('\n'))])


def test_date_shaped_student_number_still_needs_privacy_review():
    from app.services.notice_candidate_generation import _private_rows
    with pytest.raises(CandidateValidationError, match='^CANDIDATE_PRIVACY_REVIEW_REQUIRED$'):
        _private_rows([('line-0', '学号：2026'), ('line-1', '12'), ('line-2', '03')])
