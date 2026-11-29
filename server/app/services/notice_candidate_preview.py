"""Internal RF-014 coordination; no HTTP, real Provider, persistence or execution.

The snapshot reader must be bound by the caller to one authenticated owner,
batch and expected revision using read_source_snapshot. Callbacks here are
internal test seams, NOT permission to send source text to a remote model.
Privacy Guard, consent, transport limits and accounting belong to the future
approved Provider adapter. Do not expose this module directly as an API.
"""
from __future__ import annotations

from copy import deepcopy
from dataclasses import dataclass
import json
from typing import Callable

from ..ai import AIUnavailable
from .notice_candidate_content import (
    CandidateContentPreview, ContentSource, candidate_content_sources,
    validate_candidate_content,
)
from .notice_candidate_validation import (
    CandidatePreview, CandidateValidationError, validate_candidate_output,
)


@dataclass(frozen=True)
class ContentCandidate:
    """Allowlisted callback metadata; never retain the validation candidate.

    Verified quotes are supplied separately as ContentSource objects. In
    particular, serialization must not expose full source text or references
    back to the coordinator's trusted validation state.
    """

    candidate_id: str
    kind: str
    title: str
    course_id: str | None


@dataclass(frozen=True)
class CheckedCandidate:
    candidate: CandidatePreview
    content: CandidateContentPreview


def _fingerprint(snapshot: dict) -> str:
    # Capture the whole authorized snapshot, including text, line identities,
    # parents and file availability: batch revision alone is insufficient.
    return json.dumps(snapshot, ensure_ascii=False, sort_keys=True, separators=(',', ':'))


def _generate(callback, *args):
    try:
        return callback(*args)
    except (AIUnavailable, TimeoutError):
        raise CandidateValidationError('CANDIDATE_ANALYSIS_UNAVAILABLE') from None


def coordinate_candidate_preview(
    read_snapshot: Callable[[], dict],
    source_ids: tuple[str, ...],
    generate_candidates: Callable[[dict], object],
    generate_content: Callable[[ContentCandidate, tuple[ContentSource, ...]], object],
) -> tuple[CheckedCandidate, ...]:
    """Validate ordinary Case previews all-or-error and recheck before return.

    Only selected sources reach the internal generator. Every selected source
    must be available even if the generated output does not reference it.
    Courses remain unsupported until the authenticated course context is agreed.
    No automatic retries; empty output is valid and still requires a recheck.
    The reader must release its read transaction before callbacks run. A final
    recheck cannot authorize a later write: confirmation must recheck again.
    """
    if (not isinstance(source_ids, tuple) or not source_ids or len(source_ids) > 20
            or any(not isinstance(item, str) or not item.strip() for item in source_ids)
            or len(set(source_ids)) != len(source_ids)):
        raise CandidateValidationError('CANDIDATE_SELECTION_INVALID')
    snapshot = deepcopy(read_snapshot())
    fingerprint = _fingerprint(snapshot)
    rows = snapshot.get('sources', [])
    sources = {row['source_id']: row for row in rows}
    if len(sources) != len(rows) or any(item not in sources for item in source_ids):
        raise CandidateValidationError('CANDIDATE_SOURCE_INVALID')
    selected = {**snapshot, 'sources': [sources[item] for item in source_ids]}
    if any(row.get('extraction', {}).get('state') != 'available' for row in selected['sources']):
        raise CandidateValidationError('CANDIDATE_SOURCE_UNAVAILABLE')
    # Never let a callback mutate the trusted snapshot used by validators.
    payload = _generate(generate_candidates, deepcopy(selected))
    candidates = validate_candidate_output(payload, selected)
    result = []
    for candidate in candidates:
        # Construct a separate allowlisted value, rather than hiding fields on
        # CandidatePreview: repr=False does not exclude them from asdict().
        item = ContentCandidate(candidate.candidate_id, candidate.kind,
                                candidate.title, candidate.course_id)
        content = _generate(generate_content, item, candidate_content_sources(candidate))
        result.append(CheckedCandidate(candidate, validate_candidate_content(candidate, content)))
    if _fingerprint(read_snapshot()) != fingerprint:
        raise CandidateValidationError('CANDIDATE_SOURCE_STALE')
    return tuple(result)
