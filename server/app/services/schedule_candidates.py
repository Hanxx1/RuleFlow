"""Bounded deterministic alternatives using the same hard constraints as preview."""
from collections import Counter
from datetime import timedelta

from .schedule import parse_instant, preview_schedule, timezone_for


def generate_candidates(tasks, edges, existing, start, end, zone, statuses, preferences,
                        *, all_task_durations, preferred_hour):
    def solve(bounds):
        return preview_schedule(tasks, edges, existing, start, end, zone, statuses, preferences,
                                all_task_durations=all_task_durations, earliest_by_task=bounds)

    baseline = solve({})
    attempts = [baseline]
    # Branch from actual placements so occupied mornings and late predecessors still vary.
    first_slots = {}
    for item in baseline['suggestions']:
        first_slots.setdefault(item['task_id'], parse_instant(item['starts_at']))
    tz = timezone_for(zone)
    for task_id, slot in list(first_slots.items())[:3]:
        local = slot.astimezone(tz)
        preferred = local.replace(hour=preferred_hour, minute=0)
        if preferred <= local:
            preferred += timedelta(days=1)
        for bound in sorted({slot + timedelta(minutes=30), preferred}):
            if bound < end:
                attempts.append(solve({task_id: bound}))

    distinct = {}
    for plan in attempts:
        items = plan['suggestions']
        signature = tuple(sorted((i['task_id'], i['starts_at'], i['ends_at']) for i in items))
        if not signature or signature in distinct:
            continue
        loads = Counter()
        deviation = 0
        for item in items:
            local = parse_instant(item['starts_at']).astimezone(tz)
            loads[local.date()] += item['scheduled_minutes']
            deviation += abs(local.hour * 60 + local.minute - preferred_hour * 60)
        finish = max(i['ends_at'] for i in items)
        elapsed = (parse_instant(finish) - start).total_seconds() / 60
        peak = max(loads.values())
        distance = round(deviation / len(items))
        # Lower cost wins among plans covering the same number of selected tasks.
        cost = round(elapsed / 60 + peak / 30 + distance / 30, 2)
        metrics = dict(cost=cost, finish_at=finish, peak_minutes=peak,
                       preference_distance_minutes=distance,
                       scheduled_tasks=len({i['task_id'] for i in items}))
        distinct[signature] = dict(**plan, metrics=metrics)
    ranked = sorted(distinct, key=lambda k: (-distinct[k]['metrics']['scheduled_tasks'],
                                             distinct[k]['metrics']['cost'], k))
    best = distinct[ranked[0]]['metrics']['scheduled_tasks'] if ranked else 0
    return {'candidates': [distinct[k] for k in ranked[:3]
                           if distinct[k]['metrics']['scheduled_tasks'] == best],
            'unscheduled': baseline['unscheduled'] if not ranked else [],
            'attempts': len(attempts)}
