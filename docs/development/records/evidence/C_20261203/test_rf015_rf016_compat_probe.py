"""Local integration probe for two unmerged slices; not a public API contract."""
from app.services.notice_candidate_storage import read_latest_candidate_set, read_candidate_set
from app.services.notice_candidate_confirmation import confirm_candidate, read_confirmation
from test_notice_candidate_confirmation import ready, arguments, stored_setup, setup
from test_notice_candidate_storage import decide


def test_latest_restores_decisions_across_create_ignore_and_receipt_replay(ready):
    kwargs, connection, saved = ready

    def latest():
        return read_latest_candidate_set(kwargs['open_connection'], owner_id=kwargs['owner_id'],
            batch_id=kwargs['batch_id'], original_root=kwargs['original_root'])

    current = latest()
    assert current == saved | {'candidates': [
        {**saved['candidates'][0], 'decision_revision': 1,
         'decision': current['candidates'][0]['decision']}, *saved['candidates'][1:]]}
    first_args = arguments(ready)
    first_args['request'].update(expected_analysis_version=current['analysis_version'],
        expected_batch_revision=current['batch_revision'], expected_snapshot_sha256=current['snapshot_sha256'],
        expected_decision_revision=current['candidates'][0]['decision_revision'])
    first = confirm_candidate(**first_args)
    second = saved['candidates'][1]
    decide((kwargs, connection, saved), saved, candidate_id=second['id'],
        decision={'action': 'ignore', 'title': '暂不办理', 'source_refs': []})
    current = latest()
    second_args = arguments(ready, operation_key='ignore-second', action='ignore', source_refs=[],
        expected_analysis_version=current['analysis_version'],
        expected_batch_revision=current['batch_revision'], expected_snapshot_sha256=current['snapshot_sha256'],
        expected_decision_revision=current['candidates'][1]['decision_revision'])
    second_args['candidate_id'] = second['id']
    ignored = confirm_candidate(**second_args)
    before = list(connection.iterdump())
    assert latest() == read_candidate_set(kwargs['open_connection'], owner_id=kwargs['owner_id'],
        set_id=saved['id'], original_root=kwargs['original_root'])
    assert confirm_candidate(**first_args) == first
    assert confirm_candidate(**second_args) == ignored
    assert read_confirmation(kwargs['open_connection'], owner_id=kwargs['owner_id'],
        operation_key='confirm-1') == first
    assert list(connection.iterdump()) == before
    assert connection.execute('SELECT COUNT(*) FROM cases').fetchone()[0] == 1
    assert connection.execute('SELECT COUNT(*) FROM tasks').fetchone()[0] == 0
    assert connection.execute('PRAGMA foreign_key_check').fetchall() == []
