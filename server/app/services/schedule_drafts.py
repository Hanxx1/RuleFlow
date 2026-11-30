"""Immutable owner-scoped drafts with optimistic concurrency checks."""
import hashlib
import json
import uuid
from datetime import datetime, timedelta, timezone

from .schedule import parse_instant, preview_schedule, timezone_for, utc_iso


class DraftError(ValueError):
    def __init__(self, code, message, status=409):
        super().__init__(message)
        self.code, self.status = code, status


def snapshot(c, owner_id):
    payload = {}
    for table in ('tasks', 'task_edges', 'schedule_items', 'case_reviews','task_planning','schedule_locks'):
        rows = [dict(row) for row in c.execute('SELECT * FROM '+table+' WHERE owner_id=?', (owner_id,))]
        payload[table] = sorted(rows, key=lambda row: json.dumps(row, sort_keys=True))
    return hashlib.sha256(json.dumps(payload, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def create_draft(c, owner_id, result, state_hash):
    draft_id = str(uuid.uuid4())
    result = {'candidate_id': draft_id, 'revision': 1, **result}
    c.execute('INSERT INTO schedule_drafts VALUES(?,?,?,?,?,?,?)',
              (draft_id, owner_id, state_hash, json.dumps(result, ensure_ascii=False), 'pending', datetime.now(timezone.utc).isoformat(), None))
    return {**result, 'draft_id': draft_id, 'state': 'pending'}


def current_draft(c, owner_id, draft_id, revision, calendar_revision):
    row = c.execute('SELECT * FROM schedule_drafts WHERE id=? AND owner_id=?', (draft_id, owner_id)).fetchone()
    if not row:
        raise DraftError('DRAFT_NOT_FOUND', '排程草稿不存在', 404)
    result = json.loads(row['result_json'])
    if result.get('calendar_revision') is not None and calendar_revision != result.get('calendar_revision'):
        raise DraftError('CALENDAR_STALE','本机课表已变化或版本缺失，请重新预览')
    if (revision is not None and revision != result.get('revision', 1)) or c.execute(
        'SELECT 1 FROM schedule_draft_successors WHERE parent_id=?', (draft_id,)
    ).fetchone():
        raise DraftError('DRAFT_VERSION_STALE', '草案已有新版本，请重新预览')
    return row, result


def check_pending(c, owner_id, row, result):
    for item in result['suggestions']:
        for block in result.get('calendar_blocks',[]):
            if parse_instant(item['starts_at'])<parse_instant(block['ends_at']) and parse_instant(block['starts_at'])<parse_instant(item['ends_at']):
                raise DraftError('CALENDAR_CONFLICT','排程草稿与确认课表冲突')
    if snapshot(c, owner_id) != row['state_hash']:
        raise DraftError('DRAFT_STALE', '任务、核对状态或日程已变化，请重新预览')
    now_instant = datetime.now(timezone.utc)
    if any(parse_instant(item['starts_at']) < now_instant for item in result['suggestions']):
        raise DraftError('DRAFT_EXPIRED', '草案中的安排已过时，请重新预览')


def write_items(c, owner_id, result, validate):
    now = datetime.now(timezone.utc).isoformat()
    for item in result['suggestions']:
        validate(c, owner_id, item['case_id'], item['task_id'], item['starts_at'], item['ends_at'], allow_split=item.get('splittable',False))
        c.execute('INSERT INTO schedule_items(id,owner_id,case_id,task_id,title,kind,starts_at,ends_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
                  (str(uuid.uuid4()), owner_id, item['case_id'], item['task_id'], item['title'], 'task', item['starts_at'], item['ends_at'], now, now))


def commit_draft(c, owner_id, draft_id, consent, validate, calendar_revision=None, revision=None):
    row, result = current_draft(c, owner_id, draft_id, revision, calendar_revision)
    if result.get('revision', 1) > 1 and revision is None:
        raise DraftError('DRAFT_VERSION_STALE', '请提供编辑后的草案版本')
    if not consent:
        raise DraftError('CONFIRMATION_REQUIRED', '请明确确认保存整份排程草稿', 422)
    if row['state'] == 'committed':
        return {'draft_id': draft_id, 'state': 'committed', 'idempotent': True}
    check_pending(c, owner_id, row, result)
    write_items(c, owner_id, result, validate)
    now = datetime.now(timezone.utc).isoformat()
    c.execute("UPDATE schedule_drafts SET state='committed',committed_at=? WHERE id=? AND owner_id=?", (now, draft_id, owner_id))
    return {'draft_id': draft_id, 'state': 'committed', 'saved_count': len(result['suggestions']), 'idempotent': False}


def validate_placement(c, owner_id, result, item, start, end):
    prefs = result['preferences']
    tz = timezone_for(result['timezone'])
    local = start.astimezone(tz)
    day = local.replace(hour=0, minute=0, second=0, microsecond=0)
    day_end = day + timedelta(days=1)
    if (start < parse_instant(result['window_start']) or end > parse_instant(result['window_end'])
            or local.minute % 30 or local.second or local.microsecond
            or start < day.replace(hour=prefs.get('work_start_hour', 8))
            or end > day.replace(hour=prefs.get('work_end_hour', 21))):
        raise DraftError('INVALID_PLACEMENT', '请选择窗口及工作时段内的整点或半点', 422)

    buffer = timedelta(minutes=prefs.get('buffer_minutes', 0))
    occupied = [dict(row) for row in c.execute(
        'SELECT kind,starts_at,ends_at FROM schedule_items WHERE owner_id=?', (owner_id,)
    )]
    occupied.extend(result.get('calendar_blocks', []))
    occupied.extend(other for other in result['suggestions'] if other is not item)
    daily = end - start
    for block in occupied:
        before, after = parse_instant(block['starts_at']), parse_instant(block['ends_at'])
        if start < after + buffer and end > before - buffer:
            raise DraftError('SLOT_CONFLICT', '与其他片段、课表或缓冲时间冲突')
        if block.get('kind') == 'task':
            daily += max(timedelta(), min(after, day_end) - max(before, day))
        if block.get('task_id') == item['task_id'] and 'segment_index' in block:
            if (block['segment_index'] < item['segment_index']) != (after <= start):
                raise DraftError('SEGMENT_ORDER', '同一任务的片段须保持顺序')
    if daily > timedelta(minutes=prefs.get('daily_max_minutes', 780)):
        raise DraftError('DAILY_LIMIT', '超出每日任务时长')


def edit_segment(c, owner_id, draft_id, edit, validate):
    row, result = current_draft(c, owner_id, draft_id, edit.revision, edit.calendar_revision)
    if row['state'] != 'pending':
        raise DraftError('DRAFT_COMMITTED', '已确认的草案不能编辑')
    check_pending(c, owner_id, row, result)
    item = next((s for s in result['suggestions'] if s['task_id'] == edit.task_id
                 and s['segment_index'] == edit.segment_index), None)
    if item is None:
        raise DraftError('SEGMENT_NOT_FOUND', '片段不存在', 404)
    try:
        start = parse_instant(edit.starts_at).astimezone(timezone.utc)
    except (ValueError, OverflowError) as exc:
        raise DraftError('INVALID_PLACEMENT', '开始时间须含有效时区', 422) from exc
    old_start = parse_instant(item['starts_at'])
    if start != old_start and item.get('fixed'):
        raise DraftError('SEGMENT_FIXED', '请先解除片段固定')
    if not parse_instant(result['window_start']) <= start < parse_instant(result['window_end']):
        raise DraftError('INVALID_PLACEMENT', '超出排程窗口', 422)
    end = start + (parse_instant(item['ends_at']) - old_start)
    validate_placement(c, owner_id, result, item, start, end)
    item.update(starts_at=utc_iso(start), ends_at=utc_iso(end), fixed=edit.fixed)
    if start < datetime.now(timezone.utc):
        raise DraftError('INVALID_PLACEMENT', '不能移动到已经过去的时段', 422)
    result.pop('recalculation', None)
    return save_revision(c, owner_id, draft_id, row, result, edit.revision, validate)


def save_revision(c, owner_id, draft_id, row, result, revision, validate):
    # Exercise the same dependency, deadline and split checks as a full commit.
    # A savepoint keeps every provisional schedule item invisible to other readers.
    c.execute('SAVEPOINT validate_segments')
    try:
        write_items(c, owner_id, result, validate)
    finally:
        c.execute('ROLLBACK TO validate_segments')
        c.execute('RELEASE validate_segments')
    result.update(candidate_id=result.get('candidate_id', draft_id), revision=revision + 1)
    result.pop('metrics', None)  # Solver scores describe the original placement only.
    updated = create_draft(c, owner_id, result, row['state_hash'])
    c.execute('INSERT INTO schedule_draft_successors(parent_id,child_id) VALUES(?,?)',
              (draft_id, updated['draft_id']))
    return updated


def recalculate_draft(c, owner_id, draft_id, request, load_context, validate):
    row, result = current_draft(c, owner_id, draft_id, request.revision, request.calendar_revision)
    if row['state'] != 'pending':
        raise DraftError('DRAFT_COMMITTED', '已确认的草案不能重算')
    check_pending(c, owner_id, row, result)
    old = result['suggestions']
    task_ids = {s['task_id'] for s in old + result['unscheduled']}
    tasks = [dict(task) for task in c.execute('SELECT * FROM tasks WHERE owner_id=?', (owner_id,))
             if task['id'] in task_ids]
    edges, occupied, statuses, durations = load_context(c, owner_id, tasks)
    fixed = [s for s in old if s.get('fixed')]
    pinned_ids = {s['task_id'] for s in fixed}
    templates = {tid: [] for tid in pinned_ids}
    for segment in old:
        if segment['task_id'] in templates:
            templates[segment['task_id']].append(segment)
    for template in templates.values():
        template.sort(key=lambda s: s['segment_index'])
    start = max(datetime.now(timezone.utc), parse_instant(result['window_start']))
    end = parse_instant(result['window_end'])
    if start >= end:
        raise DraftError('DRAFT_EXPIRED', '排程窗口已过期，请重新预览')
    plan = preview_schedule(tasks, edges, occupied + result.get('calendar_blocks', []) + fixed,
                            start, end, result['timezone'], statuses, result['preferences'],
                            all_task_durations=durations, anchored_tasks=templates)
    rejected = [s for s in plan['unscheduled']
                if not (s['reason'] == 'already_scheduled' and s['task_id'] in pinned_ids)]
    previous_tasks = {s['task_id'] for s in old}
    for item in rejected:
        if item['task_id'] in previous_tasks:
            raise DraftError('RECALCULATION_INFEASIBLE', item['title'] + '：' + item['detail'] + '。已保留原草案。')
    refs = {t['id']: json.loads(t['evidence_ids_json']) for t in tasks}
    for item in plan['suggestions'] + rejected:
        item['evidence_ids'] = refs[item['task_id']]
    suggestions = sorted(fixed + plan['suggestions'], key=lambda s: s['starts_at'])
    by_task = {}
    for segment in suggestions:
        by_task.setdefault(segment['task_id'], []).append(segment)
    for segments in by_task.values():
        for index, segment in enumerate(segments, 1):
            if segment.get('fixed'):
                if index != segment['segment_index'] or len(segments) != segment['segment_count']:
                    raise DraftError('RECALCULATION_INFEASIBLE', '无法保留固定片段的顺序，已保留原草案')
            else:
                segment.update(segment_index=index, segment_count=len(segments))
    if not suggestions:
        reason = rejected[0]['detail'] if rejected else '没有待安排的片段'
        raise DraftError('RECALCULATION_INFEASIBLE', reason + '。已保留原草案。')
    old_times = {(s['task_id'], s['segment_index']): (s['starts_at'], s['ends_at']) for s in old}
    result.update(suggestions=suggestions, unscheduled=rejected, recalculation={
        'fixed_segments': len(fixed),
        'fixed_minutes': sum(s['scheduled_minutes'] for s in fixed),
        'changed_segments': sum(old_times.get((s['task_id'], s['segment_index'])) !=
                                (s['starts_at'], s['ends_at']) for s in suggestions),
    })
    return save_revision(c, owner_id, draft_id, row, result, request.revision, validate)
