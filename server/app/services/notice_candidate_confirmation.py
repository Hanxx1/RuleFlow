"""RF-016 single-candidate confirmation, with no Provider or Task execution.

The host supplies authenticated identity, an idle connection and controlled
original storage. v23 must be installed by the shared runner before exposure.
"""
from __future__ import annotations

import json
import re
import uuid
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from .notice_candidate_storage import _json, _sha, _load, _state, _write
from .notice_candidate_validation import CandidateValidationError
from .review import now, read_review, save_review
from .dependency_candidates import extract_dependencies


class ConfirmationError(ValueError):
    def __init__(self, code, status=409):
        self.code, self.status = code, status
        super().__init__(code)


OPERATION_KEY_PATTERN = r'^[A-Za-z0-9_-]{1,200}$'


class ConfirmationRequest(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    operation_key: str = Field(min_length=1, max_length=200, pattern=OPERATION_KEY_PATTERN)
    expected_analysis_version: int = Field(gt=0)
    expected_batch_revision: int = Field(ge=0)
    expected_snapshot_sha256: str = Field(pattern=r'^[0-9a-f]{64}$')
    expected_decision_revision: int = Field(gt=0)
    action: Literal['create_case', 'link_case', 'ignore']
    target_case_id: str | None = Field(default=None, min_length=1, max_length=200)
    expected_target_review_revision: int | None = Field(default=None, ge=0)
    source_refs: list[str] = Field(max_length=20)
    consent: bool


def _request(value):
    try:
        request = ConfirmationRequest.model_validate(value)
    except ValidationError:
        raise ConfirmationError('CONFIRMATION_INVALID', 422) from None
    if not request.consent:
        raise ConfirmationError('CONFIRMATION_CONSENT_REQUIRED', 422)
    if (not request.operation_key.strip()
            or len(set(request.source_refs)) != len(request.source_refs)
            or (request.action == 'link_case') != (request.target_case_id is not None)
            or (request.action == 'link_case') != (request.expected_target_review_revision is not None)
            or (request.action == 'ignore') != (not request.source_refs)):
        raise ConfirmationError('CONFIRMATION_INVALID', 422)
    return request


def _ready(connection):
    required = {'notice_candidate_confirmations', 'notice_candidate_case_links',
                'notice_candidate_evidence_links'}
    present = {r[0] for r in connection.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    if not required <= present:
        raise ConfirmationError('CONFIRMATION_MIGRATION_REQUIRED', 503)


def read_confirmation(open_connection, *, owner_id, operation_key):
    if not isinstance(operation_key, str) or re.fullmatch(OPERATION_KEY_PATTERN, operation_key) is None:
        raise ConfirmationError('CONFIRMATION_INVALID', 422)
    with open_connection() as connection:
        _ready(connection)
        row = connection.execute('SELECT response_json FROM notice_candidate_confirmations '
            'WHERE owner_id=? AND operation_key=?', (owner_id, operation_key)).fetchone()
        if row is None:
            raise ConfirmationError('CONFIRMATION_NOT_FOUND', 404)
        return json.loads(row[0])


def _bind(connection, owner, case_id, ref, entry, timestamp):
    """Reuse only the exact source in this Case, never a different Case's ID."""
    source = connection.execute('SELECT name,extracted_text FROM import_sources '
        'WHERE owner_id=? AND id=?', (owner, entry['source_id'])).fetchone()
    locator, page = None, None
    if entry['kind'] == 'document_line':
        line = connection.execute('SELECT * FROM document_lines WHERE owner_id=? AND document_id=? AND id=?',
            (owner, entry['document_id'], entry['line_id'])).fetchone()
        if line is None:
            raise ConfirmationError('SOURCE_STALE')
        text, locator, page = line['text'], line['locator'], line['page']
    else:
        text = source['extracted_text'] if source else None
    if text is None or _sha(text) != entry['text_sha256']:
        raise ConfirmationError('SOURCE_STALE')
    # Include the stable source ref: equal text in different sources is not identity.
    evidence_id = 'block:' + str(uuid.uuid5(uuid.NAMESPACE_URL, _json([owner, case_id, ref])))
    existing = connection.execute('SELECT * FROM evidence WHERE id=?', (evidence_id,)).fetchone()
    if existing:
        if (existing['owner_id'], existing['case_id'], existing['text'], existing['source_kind']) != (
                owner, case_id, text, 'notice'):
            raise ConfirmationError('SOURCE_STALE')
    else:
        connection.execute('INSERT INTO evidence '
            '(id,owner_id,case_id,source_name,text,locator,page,created_at,source_kind) '
            "VALUES(?,?,?,?,?,?,?,?,'notice')", (evidence_id, owner, case_id, source['name'],
            text, locator, page, timestamp))
    binding = connection.execute('SELECT * FROM evidence_lines WHERE evidence_id=?', (evidence_id,)).fetchone()
    if entry['kind'] == 'document_line':
        expected = (owner, evidence_id, entry['document_id'], entry['line_id'])
        if binding and tuple(binding) != expected:
            raise ConfirmationError('SOURCE_STALE')
        if not binding:
            connection.execute('INSERT INTO evidence_lines VALUES(?,?,?,?)', expected)
    elif binding:
        raise ConfirmationError('SOURCE_STALE')
    return evidence_id, text


def _review_candidate(candidate, selected, evidence, candidate_id):
    # Shared-source quotes retain local aliases in persisted content. Resolve each
    # alias through its quote index, not by replacing arbitrary strings in JSON.
    aliases = {ref: ref for ref in selected}
    for item in candidate.get('content_refs', []):
        aliases[item['local_ref']] = candidate['quoted_sources'][item['source_ref_index']]['source_ref']

    def mapped(item):
        refs = item['evidence_ids']
        if any(aliases.get(ref) not in selected for ref in refs):
            raise ConfirmationError('CONFIRMATION_SOURCE_SELECTION_INVALID', 422)
        quotes = {}
        for ref in refs:
            key = aliases[ref]
            quote = item.get('evidence_quotes', {}).get(ref)
            if quote is not None:
                if quote not in evidence[key][1]:
                    raise ConfirmationError('SOURCE_STALE')
                # Two distinct quotes sharing a source must not overwrite one
                # another's assertion; retain the full verified source as quote.
                formal = evidence[key][0]
                quotes[formal] = evidence[key][1] if formal in quotes else quote
        return {**item, 'evidence_ids': list(dict.fromkeys(evidence[aliases[ref]][0] for ref in refs)),
                'evidence_quotes': quotes}

    actions = [dict(mapped(item), id=f'{candidate_id}:action:{index}',
                    proposed_deadline=item.get('deadline'), deadline=None)
               for index, item in enumerate(candidate['analysis']['tasks'])]
    dates = [dict(mapped(item), id=f'{candidate_id}:date:{index}')
             for index, item in enumerate(candidate['dates'])]

    def ast(node):
        result = dict(node)
        if 'evidence' in result:
            if any(aliases.get(ref) not in selected for ref in result['evidence']):
                raise ConfirmationError('CONFIRMATION_SOURCE_SELECTION_INVALID', 422)
            result['evidence'] = list(dict.fromkeys(evidence[aliases[ref]][0] for ref in result['evidence']))
        if 'args' in result:
            result['args'] = [ast(child) for child in result['args']]
        return result

    analysis = dict(candidate['analysis'])
    for field in ('rules', 'materials', 'tasks', 'external_references', 'unsupported_conditions'):
        if field in analysis:
            analysis[field] = [mapped(item) for item in analysis[field]]
    for rule in analysis.get('rules', []):
        rule['ast'] = ast(rule['ast'])
    for field in ('audience', 'submission'):
        if analysis.get(field) is not None:
            analysis[field] = mapped(analysis[field])
    return {'actions': actions, 'dates': dates,
            'dependencies': extract_dependencies(actions, list(evidence.values())),
            'analysis': analysis,
            'schema_version': 'review-3', 'analysis_mode': 'notice_candidate',
            'review_reasons': candidate['review_reasons']}


def confirm_candidate(open_connection, *, owner_id, set_id, candidate_id, request, original_root):
    request = _request(request)
    digest = _sha(_json({'protocol': 1, 'set_id': set_id, 'candidate_id': candidate_id,
                        'request': request.model_dump() | {'source_refs': sorted(request.source_refs)}}))
    with _write(open_connection) as connection:
        _ready(connection)
        receipt = connection.execute('SELECT request_sha256,response_json FROM notice_candidate_confirmations '
            'WHERE owner_id=? AND operation_key=?', (owner_id, request.operation_key)).fetchone()
        if receipt:
            if receipt['request_sha256'] != digest:
                raise ConfirmationError('OPERATION_KEY_CONFLICT')
            return json.loads(receipt['response_json'])
        try:
            row = _load(connection, owner_id, set_id)
        except CandidateValidationError:
            raise ConfirmationError('CANDIDATE_NOT_FOUND', 404) from None
        item = connection.execute('SELECT * FROM notice_candidates WHERE owner_id=? AND set_id=? AND id=?',
            (owner_id, set_id, candidate_id)).fetchone()
        if item is None:
            raise ConfirmationError('CANDIDATE_NOT_FOUND', 404)
        if connection.execute('SELECT 1 FROM notice_candidate_confirmations '
                'WHERE owner_id=? AND set_id=? AND candidate_id=?', (owner_id, set_id, candidate_id)).fetchone():
            raise ConfirmationError('CANDIDATE_ALREADY_FINAL')
        if ((row['analysis_version'], row['batch_revision'], row['snapshot_sha256'], item['decision_revision']) !=
                (request.expected_analysis_version, request.expected_batch_revision,
                 request.expected_snapshot_sha256, request.expected_decision_revision)):
            raise ConfirmationError('CANDIDATE_STALE')
        reasons = _state(connection, owner_id, row, original_root)
        if reasons:
            raise ConfirmationError('SOURCE_STALE' if 'CANDIDATE_SOURCE_STALE' in reasons else 'CANDIDATE_STALE')
        decision = json.loads(item['decision_json']) if item['decision_json'] else None
        if (not decision or decision['action'] != request.action
                or decision['target_case_id'] != request.target_case_id
                or set(decision['source_refs']) != set(request.source_refs)):
            raise ConfirmationError('CANDIDATE_STALE')
        candidate = json.loads(item['candidate_json'])
        if request.action != 'ignore' and candidate['kind'] != 'case':
            raise ConfirmationError('CANDIDATE_KIND_UNSUPPORTED', 422)
        if not set(request.source_refs) <= set(candidate['source_refs']):
            raise ConfirmationError('CONFIRMATION_SOURCE_SELECTION_INVALID', 422)
        timestamp, case_id, review, evidence = now(), None, None, {}
        if request.action != 'ignore':
            previous = None
            if request.action == 'link_case':
                case = connection.execute('SELECT * FROM cases WHERE owner_id=? AND id=?',
                    (owner_id, request.target_case_id)).fetchone()
                if case is None:
                    raise ConfirmationError('CANDIDATE_NOT_FOUND', 404)
                if case['status'] not in {'draft', 'review', 'in_progress'}:
                    raise ConfirmationError('CASE_NOT_WRITABLE')
                case_id = case['id']
                previous = read_review(connection, owner_id, case_id)
                if (previous['revision'] if previous else 0) != request.expected_target_review_revision:
                    raise ConfirmationError('CASE_REVIEW_STALE')
                # An unreviewed legacy Case may contain existing tasks. Do not
                # manufacture a new Review that silently omits those actions.
                if previous is None and connection.execute('SELECT 1 FROM tasks WHERE owner_id=? AND case_id=?',
                        (owner_id, case_id)).fetchone():
                    raise ConfirmationError('CASE_REVIEW_STALE')
            else:
                case_id = str(uuid.uuid4())
                connection.execute('INSERT INTO cases '
                    '(id,owner_id,title,category,status,relevance,created_at,updated_at) '
                    "VALUES(?,?,?,'other','review','UNKNOWN',?,?)",
                    (case_id, owner_id, decision['title'], timestamp, timestamp))
            snapshot = json.loads(row['source_snapshot_json'])
            for ref in request.source_refs:
                evidence[ref] = _bind(connection, owner_id, case_id, ref, snapshot['refs'][ref], timestamp)
            proposal = _review_candidate(candidate, set(request.source_refs), evidence, candidate_id)
            if previous:
                combined_analysis = dict(previous['candidate'].get('analysis', {}))
                for field in ('rules', 'materials', 'tasks', 'external_references', 'unsupported_conditions'):
                    combined_analysis[field] = combined_analysis.get(field, []) + proposal['analysis'].get(field, [])
                proposal = {**previous['candidate'], **{
                    key: previous['candidate'].get(key, []) + proposal[key]
                    for key in ('actions', 'dates', 'dependencies')},
                    'linked_candidate_analyses': previous['candidate'].get('linked_candidate_analyses', [])
                        + [{'candidate_id': candidate_id, 'analysis': proposal['analysis']}],
                    'analysis': combined_analysis,
                    'review_reasons': sorted(set(previous['candidate'].get('review_reasons', [])
                                                  + proposal['review_reasons']))}
            save_review(connection, owner_id, case_id, proposal)
            connection.execute('INSERT INTO analysis_review_versions '
                'SELECT owner_id,case_id,revision,candidate_json,? FROM case_reviews WHERE owner_id=? AND case_id=?',
                (timestamp, owner_id, case_id))
            review = read_review(connection, owner_id, case_id)
        response = {'operation_key': request.operation_key, 'set_id': set_id, 'candidate_id': candidate_id,
            'analysis_version': row['analysis_version'], 'decision_revision': item['decision_revision'],
            'action': request.action, 'case_id': case_id,
            'evidence_map': [{'source_ref': ref, 'evidence_id': evidence[ref][0]} for ref in sorted(evidence)],
            'review_revision': review['revision'] if review else None,
            'review_status': review['status'] if review else None, 'confirmed_at': timestamp}
        connection.execute('INSERT INTO notice_candidate_confirmations '
            '(owner_id,operation_key,set_id,candidate_id,decision_revision,action,case_id,request_sha256,response_json,confirmed_at) '
            'VALUES(?,?,?,?,?,?,?,?,?,?)', (owner_id, request.operation_key, set_id, candidate_id,
            item['decision_revision'], request.action, case_id, digest, _json(response), timestamp))
        if case_id:
            connection.execute('INSERT INTO notice_candidate_case_links VALUES(?,?,?,?)',
                (owner_id, set_id, candidate_id, case_id))
            for ref, (evidence_id, _) in evidence.items():
                connection.execute('INSERT INTO notice_candidate_evidence_links VALUES(?,?,?,?,?,?)',
                    (owner_id, set_id, candidate_id, case_id, ref, evidence_id))
        return response
