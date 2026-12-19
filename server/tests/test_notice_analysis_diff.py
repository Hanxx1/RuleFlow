"""RF-019 observed differences, not confirmation or automatic invalidation."""
from copy import deepcopy
from dataclasses import FrozenInstanceError
import json

import pytest

from app.ai import AIAnalysis
from app.services.date_candidates import extract_dates
from app.services.notice_analysis_diff import (
    NoticeDiffError, compare_notice_analyses, snapshot_notice_analysis,
)


def analysis(**patch):
    return AIAnalysis(**patch).model_dump()


def quoted(**values):
    return {'evidence_ids': ['block:notice'], 'evidence_quotes': {'block:notice': '申请表'}, **values}


def snapshot(revision, content=None, **patch):
    return snapshot_notice_analysis(**(dict(owner_id='owner', case_id='case', revision=revision,
        analysis=analysis() if content is None else content, dates=[],
        evidence={'block:notice': '请提交申请表。'}) | patch))


def compare(old, new):
    return compare_notice_analyses(old, new).data()


def test_unique_deadline_change_keeps_both_original_quotes_and_requires_review():
    def dated(revision, text):
        return snapshot(revision, dates=extract_dates([('block:notice', text)]), evidence={'block:notice': text})
    result = compare(dated(1, '报名截止2026-12-10。'), dated(2, '报名截止2026-12-12。'))
    change, = result['changes']
    assert change['kind'] == 'content_changed' and change['section'] == 'dates'
    assert 'value' in change['changed_fields']
    assert change['before'][0]['content']['value'] == '2026-12-10'
    assert change['after'][0]['content']['value'] == '2026-12-12'
    assert change['before'][0]['citations'][0]['quote'] == '报名截止2026-12-10'
    assert change['after'][0]['citations'][0]['quote'] == '报名截止2026-12-12'
    assert result['applied'] is False and result['eligibility'] == 'UNKNOWN' and result['review_required']


def test_rules_materials_and_step_changes_have_specific_fields_and_no_eligibility_evaluation():
    old = analysis(
        rules=[quoted(label='专业要求', ast={'op': 'eq', 'field': 'profile.major', 'value': '物理', 'evidence': ['block:notice']})],
        materials=[quoted(title='申请表', state='unknown')],
        tasks=[quoted(title='提交申请表', duration_minutes=30)])
    new = deepcopy(old)
    new['rules'][0]['ast']['value'] = '数学'
    new['materials'][0]['state'] = 'optional'
    new['tasks'][0]['duration_minutes'] = 60
    result = compare(snapshot(1, old), snapshot(2, new))
    by_section = {item['section']: item for item in result['changes']}
    assert set(by_section) == {'conditions', 'materials', 'steps'}
    assert by_section['conditions']['changed_fields'] == ['ast']
    assert by_section['materials']['changed_fields'] == ['state']
    assert by_section['steps']['changed_fields'] == ['duration_minutes']
    assert result['eligibility'] == 'UNKNOWN'


def test_renames_are_removed_and_added_without_fuzzy_merging():
    old = analysis(materials=[quoted(title='申请表')])
    new = analysis(materials=[quoted(title='申请登记表')])
    result = compare(snapshot(1, old), snapshot(2, new))
    assert sorted(item['kind'] for item in result['changes']) == ['added', 'removed']


def test_reordering_sections_evidence_lists_and_commutative_ast_is_not_a_change():
    refs = ['block:a', 'block:b']
    quotes = {ref: '原句' for ref in refs}
    leaves = [{'op': 'eq', 'field': 'profile.major', 'value': '物理', 'evidence': [refs[0]]},
              {'op': 'eq', 'field': 'profile.college', 'value': '理学院', 'evidence': [refs[1]]}]
    old = analysis(rules=[{'label': '范围', 'ast': {'op': 'and', 'args': leaves}, 'evidence_ids': refs, 'evidence_quotes': quotes}],
                   materials=[quoted(title='申请表'), quoted(title='成绩单')])
    new = deepcopy(old)
    new['rules'][0]['ast']['args'].reverse()
    new['rules'][0]['evidence_ids'].reverse()
    new['materials'].reverse()
    evidence = {ref: '原句' for ref in refs} | {'block:notice': '申请表'}
    result = compare(snapshot(1, old, evidence=evidence), snapshot(2, new, evidence=evidence))
    assert result['changes'] == [] and result['unchanged_count'] == 3


@pytest.mark.parametrize('mode', ['quote', 'source_text', 'source_id'])
def test_provenance_changes_are_distinct_from_content_changes(mode):
    old = analysis(materials=[quoted(title='申请表')])
    new, evidence = deepcopy(old), {'block:notice': '请提交申请表。'}
    if mode == 'quote':
        new['materials'][0]['evidence_quotes']['block:notice'] = '提交申请表'
    elif mode == 'source_text':
        evidence['block:notice'] += '本次补充说明。'
    else:
        new['materials'][0].update(evidence_ids=['block:new'], evidence_quotes={'block:new': '申请表'})
        evidence = {'block:new': '请提交申请表。'}
    result = compare(snapshot(1, old), snapshot(2, new, evidence=evidence))
    change, = result['changes']
    assert change['kind'] == 'evidence_changed' and change['changed_fields'] == []


@pytest.mark.parametrize('op', ['and', 'or'])
def test_swapped_branch_bindings_are_evidence_changes_but_reordering_is_not(op):
    refs = ['block:a', 'block:b']
    leaves = [{'op': 'eq', 'field': 'profile.major', 'value': '物理', 'evidence': [refs[0]]},
              {'op': 'eq', 'field': 'profile.college', 'value': '理学院', 'evidence': [refs[1]]}]
    old = analysis(rules=[{'label': '范围', 'ast': {'op': op, 'args': leaves},
                          'evidence_ids': refs, 'evidence_quotes': {ref: '原句' for ref in refs}}])
    new = deepcopy(old)
    args = new['rules'][0]['ast']['args']
    args[0]['evidence'], args[1]['evidence'] = args[1]['evidence'], args[0]['evidence']
    evidence = {ref: '原句' for ref in refs}
    change, = compare(snapshot(1, old, evidence=evidence), snapshot(2, new, evidence=evidence))['changes']
    assert change['kind'] == 'evidence_changed' and change['changed_fields'] == []
    reordered = deepcopy(old)
    reordered['rules'][0]['ast']['args'].reverse()
    assert compare(snapshot(1, old, evidence=evidence), snapshot(2, reordered, evidence=evidence))['changes'] == []


@pytest.mark.parametrize('text,short', [
    ('报名截止2026-12-10 18:00北京时间。', '报名截止2026-12-10'),
    ('报名截止2026-12-10 18:00 UTC。', '报名截止2026-12-10 18:00'),
    ('报名截止2026-12-10 18:00北京时间。', '报名截止2026-12-10 18:00'),
])
def test_truncated_date_quote_cannot_hide_full_source_time_or_zone(text, short):
    dates = extract_dates([('block:notice', short)])
    result = compare(snapshot(1, dates=dates, evidence={'block:notice': text}),
                     snapshot(2, dates=dates, evidence={'block:notice': text}))
    assert 'DATE_EXTRACTION_MISMATCH' in result['review_reasons']
    assert result['review_required'] and result['applied'] is False


def test_full_source_date_can_use_short_quote_if_values_match_and_ambiguous_quotes_require_review():
    text = '报名截止2026-12-10 18:00北京时间。'
    dates = extract_dates([('block:notice', text)])
    dates[0]['quote'] = '报名截止2026-12-10'
    result = compare(snapshot(1, dates=dates, evidence={'block:notice': text}),
                     snapshot(2, dates=dates, evidence={'block:notice': text}))
    assert 'DATE_EXTRACTION_MISMATCH' not in result['review_reasons']
    repeated = text + text.replace('18:00', '19:00')
    result = compare(snapshot(1, dates=dates, evidence={'block:notice': repeated}),
                     snapshot(2, dates=dates, evidence={'block:notice': repeated}))
    assert 'DATE_EXTRACTION_MISMATCH' in result['review_reasons']


@pytest.mark.parametrize('section', ['materials', 'tasks'])
def test_duplicate_titles_do_not_pair_using_list_position(section):
    field = 'state' if section == 'materials' else 'duration_minutes'
    values = ['unknown', 'optional'] if section == 'materials' else [30, 60]
    old = analysis(**{section: [quoted(title='申请表', **{field: value}) for value in values]})
    new = deepcopy(old)
    new[section][0][field] = 'missing' if section == 'materials' else 90
    result = compare(snapshot(1, old), snapshot(2, new))
    change, = result['changes']
    assert change['kind'] == 'ambiguous' and change['review_reasons'] == ['AMBIGUOUS_MATCH']
    assert result['unchanged_count'] == 1
    assert len(change['before']) == len(change['after']) == 1


@pytest.mark.parametrize('retained_reasons', [[], ['manual_check_required']])
def test_short_quote_retains_full_source_review_reasons(retained_reasons):
    short = '报名截止2026-12-10。'
    text = short + '补充报名截止2026-12-12。'
    dates = extract_dates([('block:notice', short)])
    dates[0]['review_reasons'] = retained_reasons.copy()
    original = deepcopy(dates)
    manual = [{'section': 'dates', 'key': 'deadline', 'value': '2026-12-15', 'reason': '人工确认'}]
    assert all('multiple_deadlines' in item['review_reasons']
               for item in extract_dates([('block:notice', text)]))
    before = snapshot(1, dates=dates, evidence={'block:notice': text}, manual_overrides=manual)
    after = snapshot(2, dates=dates, evidence={'block:notice': text}, manual_overrides=manual)
    result = compare(before, after)
    entry, = json.loads(after.payload_json)['entries']
    assert {'multiple_deadlines', *retained_reasons} <= set(entry['review_reasons'])
    assert entry['original'] == original[0] and dates == original
    assert result['changes'] == [] and result['review_required']
    assert {'multiple_deadlines', *retained_reasons} <= set(result['review_reasons'])
    assert 'DATE_EXTRACTION_MISMATCH' not in result['review_reasons']
    assert result['manual_overrides'] == {'before': manual, 'after': manual}
    assert not result['manual_values_changed'] and not result['applied']
    assert result['eligibility'] == 'UNKNOWN'


def test_multiple_deadlines_stay_ambiguous_without_action_identity():
    old_text = '报名截止2026-12-10。提交截止2026-12-11。'
    new_text = '报名截止2026-12-12。提交截止2026-12-13。'
    old = snapshot(1, dates=extract_dates([('block:notice', old_text)]), evidence={'block:notice': old_text})
    new = snapshot(2, dates=extract_dates([('block:notice', new_text)]), evidence={'block:notice': new_text})
    change, = compare(old, new)['changes']
    assert change['kind'] == 'ambiguous'
    assert len(change['before']) == len(change['after']) == 2


def test_duplicate_identical_entries_use_multiset_counts():
    content = analysis(materials=[quoted(title='申请表'), quoted(title='申请表')])
    same = compare(snapshot(1, content), snapshot(2, deepcopy(content)))
    assert same['changes'] == [] and same['unchanged_count'] == 2
    new = analysis(materials=[quoted(title='申请表')])
    diff = compare(snapshot(1, content), snapshot(2, new))
    assert diff['unchanged_count'] == 1 and diff['changes'][0]['kind'] == 'ambiguous'


def test_missing_evidence_and_wrong_quotes_are_visible_even_for_unchanged_content():
    content = analysis(materials=[quoted(title='申请表')])
    missing = compare(snapshot(1, content, evidence={}), snapshot(2, content, evidence={}))
    assert missing['changes'] == [] and missing['review_required']
    assert 'SOURCE_MISSING' in missing['review_reasons']
    mismatched = compare(snapshot(1, content), snapshot(2, content, evidence={'block:notice': '不同原文'}))
    entry = mismatched['changes'][0]['after'][0]
    assert 'QUOTE_MISMATCH' in entry['review_reasons']
    assert entry['citations'][0]['state'] == 'quote_mismatch'


def test_legacy_missing_quotes_are_not_synthesized_from_source_text():
    content = analysis(materials=[{'title': '申请表', 'evidence_ids': ['block:notice']}])
    result = compare(snapshot(1, content), snapshot(2, content))
    assert 'QUOTE_MISSING' in result['review_reasons'] and result['review_required']


def test_unsupported_condition_and_unknown_date_do_not_disappear_or_become_false():
    content = analysis(unsupported_conditions=[quoted(value='获奖认可目录待核对')])
    dates = extract_dates([('block:notice', '报名截止12月10日。')])
    evidence = {'block:notice': '申请表。报名截止12月10日。'}
    result = compare(snapshot(1, content, dates=dates, evidence=evidence), snapshot(2, content, dates=dates, evidence=evidence))
    assert result['changes'] == [] and result['review_required']
    assert {'UNSUPPORTED_CONDITION', 'DATE_VALUE_UNKNOWN', 'missing_year'} <= set(result['review_reasons'])
    assert result['eligibility'] == 'UNKNOWN'


def test_manual_deadline_is_preserved_when_notice_changes_and_is_not_applied():
    manual = [{'section': 'dates', 'key': 'deadline', 'value': '2026-12-15', 'reason': '人工核对老师说明'}]
    def dated(revision, text):
        return snapshot(revision, dates=extract_dates([('block:notice', text)]), evidence={'block:notice': text}, manual_overrides=manual)
    result = compare(dated(1, '报名截止2026-12-10。'), dated(2, '报名截止2026-12-12。'))
    assert result['manual_overrides'] == {'before': manual, 'after': manual}
    assert result['changes'][0]['review_reasons'] == ['MANUAL_VALUE_PRESERVED']
    assert result['manual_values_changed'] is False and result['applied'] is False


def test_manual_change_alone_requires_review_but_does_not_fabricate_notice_changes():
    manual = [{'section': 'steps', 'key': '提交申请表', 'value': {'duration_minutes': 90}, 'reason': '用户修改'}]
    result = compare(snapshot(1), snapshot(2, manual_overrides=manual))
    assert result['manual_values_changed'] and result['review_required'] and result['changes'] == []


def test_snapshots_and_report_are_immutable_copies_and_do_not_mutate_inputs():
    content = analysis(materials=[quoted(title='申请表')])
    original = deepcopy(content)
    old = snapshot(1, content)
    content['materials'][0]['title'] = 'changed later'
    new = snapshot(2, original)
    result = compare_notice_analyses(old, new)
    report = result.data()
    report['changes'].append('mutated')
    assert result.data()['changes'] == []
    with pytest.raises(FrozenInstanceError):
        old.revision = 9
    with pytest.raises(FrozenInstanceError):
        result.report_json = '{}'
    assert original['materials'][0]['title'] == '申请表'


@pytest.mark.parametrize('patch,code', [
    ({'owner_id': 'other'}, 'NOTICE_DIFF_SCOPE_MISMATCH'),
    ({'case_id': 'other'}, 'NOTICE_DIFF_SCOPE_MISMATCH'),
    ({'revision': 1}, 'NOTICE_DIFF_REVISION_INVALID'),
])
def test_same_real_subject_and_increasing_revisions_are_required(patch, code):
    with pytest.raises(NoticeDiffError, match=f'^{code}$'):
        compare(snapshot(1), snapshot_notice_analysis(**(dict(owner_id='owner', case_id='case', revision=2,
            analysis=analysis(), dates=[], evidence={}) | patch)))


@pytest.mark.parametrize('patch', [
    {'owner_id': ''}, {'revision': True}, {'revision': 0}, {'evidence': {'block:x': None}},
    {'dates': None}, {'analysis': {'rules': [], 'materials': [], 'tasks': []}},
    {'analysis': analysis(materials=[quoted(title='申请表', state='required')])},
    {'manual_overrides': [{'section': 'bad', 'key': 'k', 'value': 1, 'reason': ''}]},
    {'analysis': analysis(rules=[quoted(label='错误规则', ast={'op': 'eval', 'field': 'profile.major'})])},
])
def test_invalid_or_incomplete_input_is_not_treated_as_empty_analysis(patch):
    with pytest.raises(NoticeDiffError):
        snapshot_notice_analysis(**(dict(owner_id='owner', case_id='case', revision=1,
            analysis=analysis(), dates=[], evidence={}) | patch))


def test_date_ids_offsets_and_array_order_are_not_business_identities():
    text = '通知发布2026-12-01。报名截止2026-12-10。'
    dates = extract_dates([('block:notice', text)])
    changed = deepcopy(dates)
    for item in changed:
        item.update(id='date:regenerated', start=item['start'] + 2, end=item['end'] + 2)
    changed.reverse()
    result = compare(snapshot(1, dates=dates, evidence={'block:notice': text}),
                     snapshot(2, dates=changed, evidence={'block:notice': text}))
    assert result['changes'] == [] and result['unchanged_count'] == 2


def test_conditions_do_not_use_just_profile_field_as_identity():
    old = analysis(rules=[quoted(label='专业要求', ast={
        'op': 'eq', 'field': 'profile.major', 'value': '物理', 'evidence': ['block:notice']})])
    new = deepcopy(old)
    new['rules'][0]['label'] = '补充专业说明'
    assert sorted(item['kind'] for item in compare(snapshot(1, old), snapshot(2, new))['changes']) == ['added', 'removed']


def test_no_evidence_is_explicitly_unverified_and_inferred_values_stay_marked():
    content = analysis(materials=[{'title': '申请表'}], unsupported_conditions=[{
        'value': '候选条件', 'inferred': True}])
    result = compare(snapshot(1, content), snapshot(2, content))
    assert {'EVIDENCE_MISSING', 'UNSUPPORTED_CONDITION', 'INFERRED_VALUE'} <= set(result['review_reasons'])
    assert result['review_required']


def test_manual_overrides_reordering_is_not_a_notice_change():
    overrides = [{'section': 'steps', 'key': '填写', 'value': 60, 'reason': '人工耗时'},
                 {'section': 'dates', 'key': 'deadline', 'value': '2026-12-15', 'reason': '人工日期'}]
    result = compare(snapshot(1, manual_overrides=overrides), snapshot(2, manual_overrides=list(reversed(overrides))))
    assert not result['manual_values_changed'] and not result['review_required'] and result['changes'] == []


def test_review_reason_change_is_not_reported_as_content_or_source_change():
    text = '报名截止2026-12-10。'
    dates = extract_dates([('block:notice', text)])
    changed = deepcopy(dates)
    changed[0]['review_reasons'].append('manual_check_required')
    result = compare(snapshot(1, dates=dates, evidence={'block:notice': text}),
                     snapshot(2, dates=changed, evidence={'block:notice': text}))
    item, = result['changes']
    assert item['kind'] == 'review_state_changed' and item['changed_fields'] == []
    assert 'manual_check_required' in result['review_reasons']


@pytest.mark.parametrize('patch', [{'raw': '2026-12-12'}, {'value': '2026-12-12'}, {'role': 'event'}])
def test_parseable_date_does_not_become_grounded_just_because_quote_exists(patch):
    text = '报名截止2026-12-10。'
    dates = extract_dates([('block:notice', text)])
    changed = deepcopy(dates)
    changed[0].update(patch)
    result = compare(snapshot(1, dates=dates, evidence={'block:notice': text}),
                     snapshot(2, dates=changed, evidence={'block:notice': text}))
    after = next(value for item in result['changes'] for value in item['after'])
    assert after['citations'][0]['state'] == 'available'
    assert 'DATE_EXTRACTION_MISMATCH' in after['review_reasons']


def test_actual_confirmed_manual_deadline_and_done_task_are_not_changed():
    from app.auth import conn
    from app.services.review import read_review
    from helpers import account, client, head
    owner = account('diff-manual@example.com')
    response = client.post('/api/v1/imports/text', headers=head(owner), json={
        'text': '请提交申请表。报名截止2026-12-10。', 'consent': True})
    assert response.status_code == 200
    case_id, uid = response.json()['data']['case_id'], owner['user']['id']
    review = client.get(f'/api/v1/cases/{case_id}/reviews', headers=head(owner)).json()['data']
    response = client.post(f'/api/v1/cases/{case_id}/confirm', headers=head(owner), json={
        'revision': review['revision'], 'action_ids': [value['id'] for value in review['candidate']['actions']],
        'manual_deadline': '2026-12-15', 'no_deadline': False, 'consent': True})
    assert response.status_code == 200, response.text
    with conn() as connection:
        connection.execute("UPDATE tasks SET status='done' WHERE owner_id=? AND case_id=?", (uid, case_id))
    with conn() as connection:
        current = read_review(connection, uid, case_id)
        evidence = {row['id']: row['text'] for row in connection.execute(
            'SELECT id,text FROM evidence WHERE owner_id=? AND case_id=?', (uid, case_id))}
        manual = [{'section': 'dates', 'key': 'deadline',
                   'value': current['decision']['manual_deadline'], 'reason': '已保存的人工选择'}]
        changed = deepcopy(current['candidate'])
        changed['dates'][0]['value'] = '2026-12-12'
        changed['dates'][0]['raw'] = '2026-12-12'
        # A changed candidate value remains a proposal; the original quote is
        # deliberately unchanged and must never authorize an effective date.
        before = list(connection.iterdump())
        values = [snapshot_notice_analysis(owner_id=uid, case_id=case_id, revision=current['revision'] + index,
            analysis=value['analysis'], dates=value['dates'], evidence=evidence, manual_overrides=manual)
            for index, value in enumerate((current['candidate'], changed))]
        result = compare(*values)
        assert result['manual_overrides']['before'] == manual == result['manual_overrides']['after']
        assert result['changes'][0]['kind'] == 'content_changed' and result['applied'] is False
        assert 'DATE_EXTRACTION_MISMATCH' in result['changes'][0]['after'][0]['review_reasons']
        assert list(connection.iterdump()) == before
        assert connection.execute('SELECT deadline FROM cases WHERE id=?', (case_id,)).fetchone()[0] == '2026-12-15'
        assert connection.execute('SELECT status FROM tasks WHERE case_id=?', (case_id,)).fetchone()[0] == 'done'


def test_cycles_and_size_limits_fail_with_content_free_errors():
    content = analysis()
    content['questions'] = [content]
    with pytest.raises(NoticeDiffError, match='^NOTICE_DIFF_INPUT_LIMIT$'):
        snapshot(1, content)
    with pytest.raises(NoticeDiffError, match='^NOTICE_DIFF_INPUT_LIMIT$'):
        snapshot(1, evidence={'block:notice': 'x' * 2_000_001})


def test_actual_saved_review_snapshot_can_be_compared_without_writing_database():
    from app.auth import conn
    from app.services.review import save_review, read_review
    from helpers import account, client, head
    owner = account('diff-owner@example.com')
    response = client.post('/api/v1/imports/text', headers=head(owner), json={
        'text': '请提交申请表。报名截止2026-12-10。', 'consent': True})
    assert response.status_code == 200
    case_id, uid = response.json()['data']['case_id'], owner['user']['id']
    with conn() as connection:
        prior = read_review(connection, uid, case_id)
        content = deepcopy(prior['candidate'])
        content['analysis']['materials'][0]['state'] = 'optional'
        save_review(connection, uid, case_id, content)
    with conn() as connection:
        current = read_review(connection, uid, case_id)
        evidence = {row['id']: row['text'] for row in connection.execute(
            'SELECT id,text FROM evidence WHERE owner_id=? AND case_id=?', (uid, case_id))}
        before = list(connection.iterdump())
        values = [snapshot_notice_analysis(owner_id=uid, case_id=case_id, revision=value['revision'],
            analysis=value['candidate']['analysis'], dates=value['candidate']['dates'], evidence=evidence)
            for value in (prior, current)]
        result = compare(*values)
        assert result['changes'][0]['section'] == 'materials'
        assert result['changes'][0]['changed_fields'] == ['state']
        assert list(connection.iterdump()) == before
