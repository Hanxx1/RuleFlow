"""RF-015 internal persistence. No route, real Provider or Case confirmation.

Only generate_and_store_notice_candidates publishes model results; callers do
not submit a client-created preview for storage. Identity/root/connection scopes
come from the authenticated host. A's runner must install v21 before use.
"""
from __future__ import annotations

from contextlib import contextmanager
from datetime import datetime, timezone
import hashlib
import json
import uuid

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from .documents import content_path
from .notice_candidate_generation import _private_rows
from .notice_candidate_service import preview_notice_candidates
from .notice_candidate_validation import CandidateValidationError
from .notice_source_snapshot import SourceSnapshotError, read_source_snapshot


def _reject(code):
    raise CandidateValidationError(code)


def _json(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)


def _sha(value):
    return hashlib.sha256(value.encode('utf-8')).hexdigest()


def _snapshot(connection, owner_id, batch_id, revision, root, selected):
    raw = read_source_snapshot(connection, owner_id, batch_id, revision, original_root=root)
    sources, refs = [], {}
    found = {row['source_id'] for row in raw['sources']}
    if not set(selected) <= found:
        _reject('CANDIDATE_SOURCE_INVALID')
    for row in sorted(raw['sources'], key=lambda item: item['source_id']):
        document = row['document_ref']
        original = dict(row['original'])
        if document and row['source_id'] in selected:
            try:
                with content_path(root, owner_id, document['id']).open('rb') as stream:
                    digest = hashlib.file_digest(stream, 'sha256').hexdigest()
                if digest != document['sha256']:
                    _reject('CANDIDATE_ORIGINAL_STALE')
            except OSError:
                raise CandidateValidationError('CANDIDATE_ORIGINAL_UNAVAILABLE') from None
            original = {'state': 'verified', 'sha256': digest}
        source = {key: row[key] for key in (
            'source_id', 'kind', 'status', 'error_code', 'parent_source_id',
            'parent_reference_state', 'text_origin', 'extraction')}
        source.update(document_ref=document, original=original,
                      text_sha256=_sha(row['text']) if row['text'] is not None else None,
                      lines=[{**{key: line[key] for key in line if key != 'text'},
                              'text_sha256': _sha(line['text'])} for line in row['lines']])
        sources.append(source)
        if row['source_id'] not in selected:
            continue
        if row['status'] not in {'ready', 'completed'} or row['extraction']['state'] != 'available':
            _reject('CANDIDATE_SOURCE_UNAVAILABLE')
        rows = ([(line['line_id'], line['text']) for line in row['lines']] if document
                else [(None, row['text'])])
        redacted = dict(_private_rows(rows))
        for line_id, text in rows:
            entry = {
                'kind': 'document_line' if document else 'source_text',
                'source_id': row['source_id'],
                'document_id': document['id'] if document else None,
                'document_revision': document['revision'] if document else None,
                'document_sha256': document['sha256'] if document else None,
                'line_id': line_id, 'text_sha256': _sha(text),
                'analysis_content_hash': _sha(redacted[line_id]),
            }
            identity = [entry[key] for key in ('source_id', 'kind', 'document_id',
                'document_revision', 'document_sha256', 'line_id', 'text_sha256')]
            refs['src:' + _sha(_json(identity))] = entry
    return {'schema': 1, 'selected_source_ids': list(selected), 'sources': sources,
            'refs': dict(sorted(refs.items()))}


@contextmanager
def _write(open_connection):
    with open_connection() as connection:
        if connection.in_transaction:
            _reject('CANDIDATE_WRITE_TRANSACTION_ACTIVE')
        connection.execute('BEGIN IMMEDIATE')
        try:
            yield connection
            connection.commit()
        except BaseException:
            connection.rollback()
            raise


def _candidate(item, snapshot):
    """Replace local analysis aliases with stable source refs, never Evidence IDs."""
    stable = []
    for ref in item['source_refs']:
        matches = [key for key, entry in snapshot['refs'].items()
                   if (entry['source_id'], entry['document_id'], entry['document_revision'], entry['line_id'])
                   == (ref['source_id'], ref['document_id'], ref['document_revision'], ref['line_id'])]
        if len(matches) != 1:
            _reject('CANDIDATE_SOURCE_INVALID')
        stable.append(matches[0])
    # Source identity excludes the quote. Only identical source/quote pairs
    # are duplicates; distinct quotes must keep their own content bindings.
    pairs = [(key, ref['quote']) for key, ref in zip(stable, item['source_refs'], strict=True)]
    if len(set(pairs)) != len(pairs):
        _reject('CANDIDATE_REFERENCE_DUPLICATE')
    shared_source = len(set(stable)) != len(stable)
    aliases = {entry['local_ref']: (entry['local_ref'] if shared_source
               else stable[entry['source_ref_index']]) for entry in item['content_refs']}

    def rewrite_ast(node):
        result = dict(node)
        if 'evidence' in result:
            result['evidence'] = [aliases[ref] for ref in result['evidence']]
        if 'args' in result:
            result['args'] = [rewrite_ast(child) for child in result['args']]
        return result

    def rewrite_evidence(value):
        result = dict(value)
        if 'evidence_ids' in result:
            result['evidence_ids'] = [aliases[ref] for ref in result['evidence_ids']]
        if 'evidence_quotes' in result:
            result['evidence_quotes'] = {aliases[ref]: quote
                                         for ref, quote in result['evidence_quotes'].items()}
        if 'ast' in result:
            result['ast'] = rewrite_ast(result['ast'])
        return result

    # Only schema-defined reference positions contain aliases. Ordinary text,
    # quote values and AST comparison values must retain their exact content.
    analysis = dict(item['analysis'])
    for field in ('rules', 'materials', 'tasks', 'external_references', 'unsupported_conditions'):
        if field in analysis:
            analysis[field] = [rewrite_evidence(value) for value in analysis[field]]
    for field in ('audience', 'submission'):
        if analysis.get(field) is not None:
            analysis[field] = rewrite_evidence(analysis[field])

    result = {'candidate_key': item['preview_id'], 'kind': item['kind'], 'title': item['title'],
            'course_id': item['course_id'], 'eligibility': 'UNKNOWN',
            'source_refs': list(dict.fromkeys(stable)),
            'quoted_sources': [{'source_ref': key, 'quote': ref['quote']}
                               for key, ref in zip(stable, item['source_refs'], strict=True)],
            'analysis': analysis, 'dates': [rewrite_evidence(value) for value in item['dates']],
            'review_reasons': item['review_reasons']}
    if shared_source:
        # Reuse the preview's local_ref -> quote index mapping in candidate JSON.
        # These aliases remain candidate-local, never formal Evidence IDs.
        result['content_refs'] = [dict(entry) for entry in item['content_refs']]
    return result


def generate_and_store_notice_candidates(open_connection, *, owner_id, batch_id,
        expected_revision, original_root, source_ids, consent, complete, **generation_options):
    """Generate without a write lock, then atomically publish a complete set.

    Repeated analyses are separate immutable versions (there is no durable AI
    operation key until RF-009). Same-content saves never append to an old set.
    Every source is rechecked under the write lock, including original bytes.
    Controlled originals must not be overwritten outside the application.
    """
    observed = []

    @contextmanager
    def inspect():
        with open_connection() as connection:
            if connection.in_transaction:
                _reject('CANDIDATE_READ_TRANSACTION_ACTIVE')
            current = _snapshot(connection, owner_id, batch_id, expected_revision,
                                original_root, source_ids)
            if observed and current != observed[0]:
                _reject('CANDIDATE_SOURCE_STALE')
            if not observed:
                observed.append(current)
            yield connection

    review = preview_notice_candidates(inspect, owner_id=owner_id, batch_id=batch_id,
        expected_revision=expected_revision, original_root=original_root, source_ids=source_ids,
        consent=consent, complete=complete, **generation_options).review_data()
    snapshot = observed[0]
    candidates = [_candidate(item, snapshot) for item in review['candidates']]
    with _write(open_connection) as connection:
        if _snapshot(connection, owner_id, batch_id, expected_revision, original_root, source_ids) != snapshot:
            _reject('CANDIDATE_SOURCE_STALE')
        version = connection.execute(
            'SELECT COALESCE(MAX(analysis_version),0)+1 FROM notice_candidate_sets WHERE owner_id=? AND batch_id=?',
            (owner_id, batch_id)).fetchone()[0]
        set_id = str(uuid.uuid4())
        raw = _json(snapshot)
        connection.execute('INSERT INTO notice_candidate_sets '
            '(id,owner_id,batch_id,analysis_version,batch_revision,source_snapshot_json,snapshot_sha256,created_at) '
            'VALUES(?,?,?,?,?,?,?,?)', (set_id, owner_id, batch_id, version, expected_revision,
                                      raw, _sha(raw), datetime.now(timezone.utc).isoformat()))
        for item in candidates:
            connection.execute('INSERT INTO notice_candidates(id,owner_id,set_id,candidate_key,candidate_json) '
                'VALUES(?,?,?,?,?)', (str(uuid.uuid4()), owner_id, set_id, item['candidate_key'], _json(item)))
    return read_candidate_set(open_connection, owner_id=owner_id, set_id=set_id, original_root=original_root)


def _load(connection, owner_id, set_id):
    row = connection.execute('SELECT * FROM notice_candidate_sets WHERE owner_id=? AND id=?',
                             (owner_id, set_id)).fetchone()
    if row is None:
        _reject('CANDIDATE_SET_NOT_FOUND')
    return dict(row)


def _state(connection, owner_id, row, root):
    newest = connection.execute('SELECT MAX(analysis_version) FROM notice_candidate_sets WHERE owner_id=? AND batch_id=?',
                                 (owner_id, row['batch_id'])).fetchone()[0]
    reasons = []
    if newest != row['analysis_version']:
        reasons.append('CANDIDATE_SET_SUPERSEDED')
    snapshot = json.loads(row['source_snapshot_json'])
    try:
        current = _snapshot(connection, owner_id, row['batch_id'], row['batch_revision'], root,
                            tuple(snapshot['selected_source_ids']))
        if _json(current) != row['source_snapshot_json']:
            reasons.append('CANDIDATE_SOURCE_STALE')
    except (SourceSnapshotError, CandidateValidationError):
        reasons.append('CANDIDATE_SOURCE_STALE')
    return reasons


def _read_candidate_set(connection, owner_id, set_id, original_root):
    row = _load(connection, owner_id, set_id)
    reasons = _state(connection, owner_id, row, original_root)
    candidates = [{'id': item['id'], 'candidate': json.loads(item['candidate_json']),
                   'decision_revision': item['decision_revision'],
                   'decision': json.loads(item['decision_json']) if item['decision_json'] else None}
                  for item in connection.execute('SELECT * FROM notice_candidates WHERE owner_id=? AND set_id=? ORDER BY candidate_key,id',
                                                (owner_id, set_id))]
    return {key: row[key] for key in ('id', 'batch_id', 'analysis_version', 'batch_revision',
            'snapshot_sha256', 'created_at')} | {
        'source_snapshot': json.loads(row['source_snapshot_json']), 'persisted': True,
        'review_required': bool(reasons), 'review_reasons': reasons, 'candidates': candidates}


def read_candidate_set(open_connection, *, owner_id, set_id, original_root):
    """Restore historical candidates, explicitly marking changed/missing inputs."""
    with open_connection() as connection:
        # One read view for set, newest version, source state and decisions.
        connection.execute('SAVEPOINT notice_candidate_read')
        try:
            return _read_candidate_set(connection, owner_id, set_id, original_root)
        finally:
            connection.execute('RELEASE SAVEPOINT notice_candidate_read')


def read_latest_candidate_set(open_connection, *, owner_id, batch_id, original_root):
    """Restore the latest stored analysis without generating or writing anything.

    Authenticate the batch even if no analysis exists. None means an authorized
    batch has no saved set, not that its latest set is usable. Stale sets remain
    visible with review reasons; never fall back to an older analysis.
    """
    with open_connection() as connection:
        connection.execute('SAVEPOINT notice_candidate_latest_read')
        try:
            if connection.execute('SELECT 1 FROM import_batches WHERE owner_id=? AND id=?',
                                  (owner_id, batch_id)).fetchone() is None:
                raise SourceSnapshotError('BATCH_NOT_FOUND')
            latest = connection.execute(
                'SELECT id FROM notice_candidate_sets WHERE owner_id=? AND batch_id=? '
                'ORDER BY analysis_version DESC LIMIT 1', (owner_id, batch_id)).fetchone()
            if latest is None:
                return None
            # Selection, decisions and source checks share one SQLite read view.
            return _read_candidate_set(connection, owner_id, latest['id'], original_root)
        finally:
            connection.execute('RELEASE SAVEPOINT notice_candidate_latest_read')


class _Decision(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    action: str = Field(pattern=r'^(create_case|link_case|ignore)$')
    title: str = Field(min_length=1, max_length=300)
    source_refs: list[str] = Field(max_length=20)
    target_case_id: str | None = Field(default=None, min_length=1, max_length=200)


def save_candidate_decision(open_connection, *, owner_id, set_id, candidate_id,
        expected_decision_revision, decision, original_root):
    """CAS a review draft only. Even 'ignore' is not a confirmation receipt."""
    if type(expected_decision_revision) is not int or expected_decision_revision < 0:
        _reject('CANDIDATE_DECISION_INVALID')
    try:
        checked = _Decision.model_validate(decision)
    except ValidationError:
        raise CandidateValidationError('CANDIDATE_DECISION_INVALID') from None
    if (not checked.title.strip() or len(set(checked.source_refs)) != len(checked.source_refs)
            or (checked.action == 'link_case') != (checked.target_case_id is not None)
            or (checked.action == 'ignore' and checked.source_refs)
            or (checked.action != 'ignore' and not checked.source_refs)):
        _reject('CANDIDATE_DECISION_INVALID')
    with _write(open_connection) as connection:
        row = _load(connection, owner_id, set_id)
        candidate = connection.execute('SELECT * FROM notice_candidates WHERE owner_id=? AND set_id=? AND id=?',
                                       (owner_id, set_id, candidate_id)).fetchone()
        if candidate is None:
            _reject('CANDIDATE_NOT_FOUND')
        # v23 is optional until the confirmation branch is integrated. If it
        # exists, enforce its terminal receipt under the same write lock as CAS.
        if connection.execute("SELECT 1 FROM sqlite_master WHERE type='table' "
                              "AND name='notice_candidate_confirmations'").fetchone():
            if connection.execute('SELECT 1 FROM notice_candidate_confirmations '
                    'WHERE owner_id=? AND set_id=? AND candidate_id=?',
                    (owner_id, set_id, candidate_id)).fetchone():
                _reject('CANDIDATE_ALREADY_FINAL')
        if _state(connection, owner_id, row, original_root):
            _reject('CANDIDATE_STALE')
        original = json.loads(candidate['candidate_json'])
        if not set(checked.source_refs) <= set(original['source_refs']):
            _reject('CANDIDATE_SOURCE_INVALID')
        if checked.target_case_id is not None:
            target = connection.execute('SELECT status FROM cases WHERE owner_id=? AND id=?',
                (owner_id, checked.target_case_id)).fetchone()
            if target is None:
                _reject('CANDIDATE_TARGET_NOT_FOUND')
            if target['status'] not in {'draft', 'review', 'in_progress'}:
                _reject('CASE_NOT_WRITABLE')
        updated = connection.execute('UPDATE notice_candidates SET decision_revision=decision_revision+1,decision_json=? '
            'WHERE owner_id=? AND set_id=? AND id=? AND decision_revision=?',
            (_json(checked.model_dump()), owner_id, set_id, candidate_id, expected_decision_revision))
        if updated.rowcount != 1:
            _reject('CANDIDATE_DECISION_STALE')
    return {'candidate_id': candidate_id, 'decision_revision': expected_decision_revision + 1,
            'decision': checked.model_dump()}
