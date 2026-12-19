"""RF-019 internal, read-only comparison. No API, storage or invalidation.

The trusted host must authorize both snapshots for the same real Case and
provide historical evidence text and explicitly retained manual values. This
module cannot authorize a dict, prove historical completeness, or apply an
update. Matching keys are conservative comparison hints, never business IDs.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime
import hashlib
import json
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from ..ai import AIAnalysis, AIInvalidOutput, validate_ast
from .date_candidates import extract_dates

SECTIONS = ('conditions', 'materials', 'steps', 'dates')


class NoticeDiffError(ValueError):
    def __init__(self, code):
        self.code = code
        super().__init__(code)


def _reject(code='NOTICE_DIFF_INPUT_INVALID'):
    raise NoticeDiffError(code)


def _json(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)


def _copy(value):
    # Bound even cyclic inputs before recursive JSON/Pydantic/AST processing.
    pending, count = [(value, 0)], 0
    while pending:
        item, depth = pending.pop()
        count += 1
        if depth > 40 or count > 30_000:
            _reject('NOTICE_DIFF_INPUT_LIMIT')
        if type(item) is dict:
            if any(type(key) is not str for key in item):
                _reject()
            pending.extend((child, depth + 1) for child in item.values())
        elif type(item) is list:
            pending.extend((child, depth + 1) for child in item)
        elif type(item) not in (str, int, float, bool, type(None)):
            _reject()
    try:
        encoded = _json(value)
        if len(encoded.encode('utf-8')) > 2_000_000:
            _reject('NOTICE_DIFF_INPUT_LIMIT')
        return json.loads(encoded)
    except NoticeDiffError:
        raise
    except (TypeError, ValueError, UnicodeError):
        _reject()


class _Date(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    id: str
    raw: str = Field(min_length=1, max_length=2000)
    value: str | None
    precision: Literal['date', 'datetime']
    role: Literal['deadline', 'publication', 'event', 'unknown']
    inferred: bool
    evidence_ids: list[str] = Field(max_length=20)
    quote: str = Field(max_length=4000)
    start: int = Field(ge=0)
    end: int = Field(ge=0)
    review_reasons: list[str] = Field(max_length=30)


@dataclass(frozen=True)
class NoticeAnalysisSnapshot:
    owner_id: str
    case_id: str
    revision: int
    payload_json: str


@dataclass(frozen=True)
class NoticeAnalysisDiff:
    report_json: str

    def data(self):
        return json.loads(self.report_json)


def _ast_content(node):
    result = {key: value for key, value in node.items() if key != 'evidence'}
    if 'args' in result:
        children = [_ast_content(child) for child in result['args']]
        result['args'] = sorted(children, key=_json) if node['op'] in {'and', 'or'} else children
    return result


def _ast_refs(node):
    return set(node.get('evidence', [])) | {
        ref for child in node.get('args', []) for ref in _ast_refs(child)}


def _ast_bindings(node):
    # Keep each node's refs attached to that node; a union loses branch swaps.
    result = {key: value for key, value in node.items() if key not in {'evidence', 'args'}}
    result['evidence'] = sorted(set(node.get('evidence', [])))
    if 'args' in node:
        children = [_ast_bindings(child) for child in node['args']]
        result['args'] = sorted(children, key=_json) if node['op'] in {'and', 'or'} else children
    return result


def _date_source_review_reasons(original, evidence, extracted):
    """Return full-source reasons only for reliably matched dates; None otherwise."""
    fields = ('raw', 'value', 'precision', 'role', 'inferred')
    refs = original['evidence_ids']
    if not refs or not original['quote'].strip():
        return None
    reasons = []
    for ref in refs:
        text = evidence.get(ref)
        if text is None:
            return None
        spans, offset = [], 0
        while (start := text.find(original['quote'], offset)) >= 0:
            spans.append((start, start + len(original['quote'])))
            offset = start + 1
        # Saved offsets are not business identities. Resolve through the quote
        # in the full source, and require an unambiguous matching occurrence.
        matches = [item for item in extracted.get(ref, [])
                   if any(start <= item['start'] and item['end'] <= end for start, end in spans)]
        if len(matches) != 1 or not all(matches[0][name] == original[name] for name in fields):
            return None
        reasons.extend(matches[0]['review_reasons'])
    return reasons


def _entry(section, key, value, evidence, extracted=None):
    original = _copy(value)
    refs = original.get('evidence_ids', [])
    quotes = original.get('evidence_quotes', {})
    reasons = []
    if len(refs) != len(set(refs)):
        reasons.append('DUPLICATE_EVIDENCE')
    if set(quotes) - set(refs):
        reasons.append('UNDECLARED_QUOTE_REFERENCE')
    all_refs = set(refs) | set(quotes)
    if 'ast' in original:
        all_refs |= _ast_refs(original['ast'])
    if not all_refs:
        reasons.append('EVIDENCE_MISSING')
    citations = []
    for ref in sorted(all_refs):
        text = evidence.get(ref)
        quote = original.get('quote', '') if section == 'dates' else quotes.get(ref, '')
        state = ('source_missing' if text is None else 'quote_missing' if not quote.strip()
                 else 'quote_mismatch' if quote not in text else 'available')
        if state != 'available':
            reasons.append(state.upper())
        citations.append({'ref': ref, 'quote': quote, 'state': state,
            'source_text_sha256': hashlib.sha256(text.encode('utf-8')).hexdigest() if text is not None else None})
    content = {name: item for name, item in original.items()
               if name not in {'evidence_ids', 'evidence_quotes', 'id', 'start', 'end', 'quote', 'review_reasons'}}
    if 'ast' in content:
        content['ast'] = _ast_content(content['ast'])
    if section == 'dates':
        reasons.extend(original['review_reasons'])
        if original['value'] is None:
            reasons.append('DATE_VALUE_UNKNOWN')
        # Full source context may contain a clock/zone omitted by the short quote.
        source_reasons = _date_source_review_reasons(original, evidence, extracted or {})
        if source_reasons is None:
            reasons.append('DATE_EXTRACTION_MISMATCH')
        else:
            reasons.extend(source_reasons)
    if original.get('condition_type') == 'unsupported':
        reasons.append('UNSUPPORTED_CONDITION')
    if original.get('inferred'):
        reasons.append('INFERRED_VALUE')
    return {'section': section, 'key': key, 'content': content, 'citations': citations,
            'evidence_bindings': _ast_bindings(original['ast']) if 'ast' in original else None,
            'original': original, 'review_reasons': sorted(set(reasons))}


def snapshot_notice_analysis(*, owner_id, case_id, revision, analysis, dates, evidence,
                             manual_overrides=None):
    """Project four sections of complete analysis data, never fetch or update it.

    Missing historical evidence is retained as missing, not synthesized. The
    host must distinguish complete empty sections from unavailable analysis;
    all four supported analysis arrays are mandatory to avoid false removals.
    Dates must come from the existing extractor or its validated saved output.
    Manual overrides are caller-supplied retained values, not automatic reads.
    """
    if (any(type(value) is not str or not value.strip() or len(value) > 200
            for value in (owner_id, case_id)) or type(revision) is not int or revision < 1):
        _reject('NOTICE_DIFF_CONTEXT_INVALID')
    raw = _copy({'analysis': analysis, 'dates': dates, 'evidence': evidence,
                 'manual_overrides': [] if manual_overrides is None else manual_overrides})
    if (type(raw['analysis']) is not dict or
            not {'rules', 'materials', 'tasks', 'unsupported_conditions'} <= raw['analysis'].keys()
            or type(raw['dates']) is not list or len(raw['dates']) > 200
            or type(raw['evidence']) is not dict or len(raw['evidence']) > 1000
            or any(not key.strip() or type(value) is not str for key, value in raw['evidence'].items())):
        _reject()
    try:
        checked = AIAnalysis.model_validate(raw['analysis'], strict=True)
        if any(item.state not in {'missing', 'optional', 'unknown'} for item in checked.materials):
            _reject()
        for rule in checked.rules:
            # Reject unbounded/unknown ASTs; do not evaluate profile eligibility.
            validate_ast(rule.ast, set(rule.evidence_ids))
        checked_dates = [_Date.model_validate(value).model_dump() for value in raw['dates']]
        for value in checked_dates:
            if value['end'] < value['start']:
                _reject()
            if value['value'] is not None:
                if value['precision'] == 'date':
                    date.fromisoformat(value['value'])
                elif datetime.fromisoformat(value['value']).utcoffset() is None:
                    _reject()
        overrides = raw['manual_overrides']
        if type(overrides) is not list or len(overrides) > 200:
            _reject()
        for override in overrides:
            if (type(override) is not dict or set(override) != {'section', 'key', 'value', 'reason'}
                    or override['section'] not in SECTIONS
                    or type(override['key']) is not str or not override['key'].strip()
                    or type(override['reason']) is not str):
                _reject()
    except (ValidationError, AIInvalidOutput, ValueError, TypeError, KeyError):
        _reject()
    entries = []
    for rule in checked.rules:
        value = rule.model_dump()
        entries.append(_entry('conditions', rule.label, value, raw['evidence']))
    for item in checked.unsupported_conditions:
        entries.append(_entry('conditions', item.value or '未明确的条件',
                              {'condition_type': 'unsupported', **item.model_dump()}, raw['evidence']))
    for section, values in (('materials', checked.materials), ('steps', checked.tasks)):
        for item in values:
            entries.append(_entry(section, item.title, item.model_dump(), raw['evidence']))
    extracted = {ref: extract_dates([(ref, text)]) for ref, text in raw['evidence'].items()} if checked_dates else {}
    for item in checked_dates:
        entries.append(_entry('dates', item['role'], item, raw['evidence'], extracted))
    return NoticeAnalysisSnapshot(owner_id, case_id, revision,
        _json({'entries': entries, 'manual_overrides': overrides}))


def _signature(entry):
    return _json({key: entry[key] for key in ('content', 'citations', 'evidence_bindings', 'review_reasons')})


def compare_notice_analyses(before: NoticeAnalysisSnapshot, after: NoticeAnalysisSnapshot):
    """Compare observations, preserving manual values without applying a policy.

    Unique labels/titles (or a unique date role) can be shown side by side.
    Renames are add/remove observations, never a fuzzy identity match. Exact
    multiset matches are consumed first; duplicate-key leftovers are ambiguous.
    A removed observation never revokes a previously confirmed requirement.
    """
    if not isinstance(before, NoticeAnalysisSnapshot) or not isinstance(after, NoticeAnalysisSnapshot):
        _reject('NOTICE_DIFF_CONTEXT_INVALID')
    if (before.owner_id, before.case_id) != (after.owner_id, after.case_id):
        _reject('NOTICE_DIFF_SCOPE_MISMATCH')
    if after.revision <= before.revision:
        _reject('NOTICE_DIFF_REVISION_INVALID')
    left, right = json.loads(before.payload_json), json.loads(after.payload_json)
    groups = {}
    for side, payload in enumerate((left, right)):
        for entry in payload['entries']:
            groups.setdefault((entry['section'], entry['key']), [[], []])[side].append(entry)
    overrides = {'before': left['manual_overrides'], 'after': right['manual_overrides']}
    manual_values_changed = sorted(left['manual_overrides'], key=_json) != sorted(right['manual_overrides'], key=_json)
    manual_keys = {(item['section'], item['key']) for values in overrides.values() for item in values}
    changes, unchanged = [], 0
    reasons = {reason for payload in (left, right) for item in payload['entries'] for reason in item['review_reasons']}
    for (section, key), (old, new) in sorted(groups.items()):
        ambiguous = len(old) > 1 or len(new) > 1
        remaining = list(new)
        unmatched = []
        for item in sorted(old, key=_signature):
            match = next((index for index, value in enumerate(remaining) if _signature(item) == _signature(value)), None)
            if match is None:
                unmatched.append(item)
            else:
                unchanged += 1
                remaining.pop(match)
        if not unmatched and not remaining:
            continue
        group_reasons = []
        if ambiguous:
            kind, fields = 'ambiguous', []
            group_reasons.append('AMBIGUOUS_MATCH')
        elif not unmatched:
            kind, fields = 'added', []
        elif not remaining:
            kind, fields = 'removed', []
        else:
            a, b = unmatched[0], remaining[0]
            fields = sorted(name for name in a['content'].keys() | b['content'].keys()
                            if _json(a['content'].get(name)) != _json(b['content'].get(name)))
            kind = ('content_changed' if fields else 'evidence_changed'
                    if a['citations'] != b['citations'] or a['evidence_bindings'] != b['evidence_bindings']
                    else 'review_state_changed')
        if (section, key) in manual_keys:
            group_reasons.append('MANUAL_VALUE_PRESERVED')
        changes.append({'section': section, 'key': key, 'kind': kind, 'changed_fields': fields,
                        'before': sorted(unmatched, key=_signature), 'after': sorted(remaining, key=_signature),
                        'review_reasons': group_reasons})
    return NoticeAnalysisDiff(_json({'case_id': before.case_id, 'before_revision': before.revision,
        'after_revision': after.revision, 'coverage': list(SECTIONS), 'changes': changes,
        'unchanged_count': unchanged, 'manual_overrides': overrides,
        'manual_values_changed': manual_values_changed,
        'review_reasons': sorted(reasons), 'review_required': bool(changes or reasons or manual_values_changed),
        'eligibility': 'UNKNOWN', 'applied': False}))
