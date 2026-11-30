"""Internal RF-014 application service; not an approved API or public DTO.

The host supplies an authenticated owner and a short-lived connection scope.
The completion callback is still injected: no configured Provider, network,
route, storage or execution is registered here. Timeout values are cooperative;
a transport must enforce them. We reject late replies but cannot interrupt a
synchronous callback or undo its charges.
"""
from __future__ import annotations

from dataclasses import dataclass
import json
import math
from pathlib import Path
import time
from typing import Callable, ContextManager

from ..ai import AIInvalidOutput, AIUnavailable
from .notice_candidate_generation import GenerationRequest, generate_candidate_preview
from .notice_candidate_validation import CandidateValidationError
from .notice_source_snapshot import read_source_snapshot


@dataclass(frozen=True)
class NoticeCandidateReview:
    # A JSON snapshot prevents consumers from mutating a retained result.
    # This is an internal review view, not a persisted candidate or EvidenceRef.
    review_json: str

    def review_data(self) -> dict:
        """Return a fresh value with only explicitly projected review fields."""
        return json.loads(self.review_json)


def _reject(code):
    raise CandidateValidationError(code)


def _seconds(value):
    return (type(value) in (int, float) and 0 < value <= 60
            and math.isfinite(value))


def preview_notice_candidates(
    open_connection: Callable[[], ContextManager], *, owner_id: str,
    batch_id: str, expected_revision: int, original_root: Path,
    source_ids: tuple[str, ...], consent: bool,
    complete: Callable[[GenerationRequest, float], str],
    total_timeout_seconds: float = 60, per_call_timeout_seconds: float = 25,
    max_calls: int = 6, _clock: Callable[[], float] = time.monotonic,
) -> NoticeCandidateReview:
    """Bind trusted identity/version, generate, recheck and project a review.

    Identity and original_root must come from the authenticated host, never
    model output. The connection context must release its connection/lease on
    exit and must not supply a connection participating in an outer transaction.
    Each read finishes before a completion callback starts. No automatic retry,
    persisted receipt, budget accounting or permission to confirm is implied.
    """
    if consent is not True:
        _reject('CANDIDATE_CONSENT_REQUIRED')
    if (not isinstance(owner_id, str) or not owner_id.strip() or len(owner_id) > 200
            or not isinstance(batch_id, str) or not batch_id.strip() or len(batch_id) > 200
            or type(expected_revision) is not int or expected_revision < 0):
        _reject('CANDIDATE_CONTEXT_INVALID')
    if (not isinstance(source_ids, tuple) or not 1 <= len(source_ids) <= 20
            or any(not isinstance(value, str) or not value.strip() or len(value) > 200
                   for value in source_ids)
            or len(set(source_ids)) != len(source_ids)):
        _reject('CANDIDATE_SELECTION_INVALID')
    if not _seconds(total_timeout_seconds) or not _seconds(per_call_timeout_seconds):
        _reject('CANDIDATE_TIMEOUT_INVALID')
    if type(max_calls) is not int or not 1 <= max_calls <= 21:
        _reject('CANDIDATE_CALL_LIMIT_INVALID')

    deadline = _clock() + total_timeout_seconds

    def remaining():
        value = deadline - _clock()
        if value <= 0:
            _reject('CANDIDATE_DEADLINE_EXCEEDED')
        return value

    def read():
        remaining()
        with open_connection() as connection:
            if connection.in_transaction:
                _reject('CANDIDATE_READ_TRANSACTION_ACTIVE')
            snapshot = read_source_snapshot(connection, owner_id, batch_id,
                                            expected_revision, original_root=original_root)
        remaining()
        return snapshot

    def generate(request):
        timeout = min(per_call_timeout_seconds, remaining())
        call_deadline = _clock() + timeout
        try:
            raw = complete(request, timeout)
        except TimeoutError:
            raise CandidateValidationError('CANDIDATE_DEADLINE_EXCEEDED') from None
        except AIInvalidOutput:
            raise CandidateValidationError('CANDIDATE_OUTPUT_INVALID') from None
        except AIUnavailable:
            raise CandidateValidationError('CANDIDATE_ANALYSIS_UNAVAILABLE') from None
        if _clock() >= call_deadline:
            _reject('CANDIDATE_DEADLINE_EXCEEDED')
        remaining()
        return raw

    checked = generate_candidate_preview(read, source_ids, generate,
                                         consent=True, max_calls=max_calls)
    candidates = []
    for item in checked:
        candidate, content = item.candidate, item.content
        candidates.append({
            'preview_id': candidate.candidate_id,
            'kind': candidate.kind, 'title': candidate.title,
            'course_id': candidate.course_id,
            'source_refs': [ref.model_dump() for ref in candidate.source_refs],
            # Aliases explain each analysis reference, not formal Evidence IDs.
            'content_refs': [{'local_ref': source.local_ref,
                              'source_ref_index': source.source_ref_index}
                             for source in content.sources],
            'analysis': json.loads(content.analysis_json),
            'dates': json.loads(content.dates_json),
            'eligibility': 'UNKNOWN',
            'review_reasons': list(dict.fromkeys(
                (*candidate.review_reasons, *content.review_reasons))),
        })
    result = NoticeCandidateReview(json.dumps({
        'batch_id': batch_id, 'batch_revision': expected_revision,
        'selected_source_ids': list(source_ids), 'persisted': False,
        'candidates': candidates,
    }, ensure_ascii=False, separators=(',', ':')))
    remaining()
    return result
