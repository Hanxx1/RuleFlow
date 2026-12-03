"""C-internal CM-004 version gate; not a course authorization or HTTP DTO.

The authenticated host must first authorize the course/link and supply its saved
Document version, connection, original root and trusted build-metadata reader.
This module neither installs a repository nor adapts B's public callbacks yet.
"""
from dataclasses import dataclass
import re
from typing import Callable, Literal

from .knowledge_index_verification import verify_knowledge_index


@dataclass(frozen=True)
class CourseMaterialVerification:
    status: Literal['valid', 'unauthorized', 'document_changed', 'original_missing',
                    'index_missing', 'index_version_unknown', 'pending_verification']
    reason: str
    version: tuple[int, str] | None = None


def inspect_course_material_version(connection, *, owner_id: str, document_id: str,
                                    expected_revision: int, expected_sha256: str,
                                    original_root, read_metadata: Callable | None = None
                                    ) -> CourseMaterialVerification:
    """Compare a saved link with actual Document bytes and the verified index.

    All reads share a SAVEPOINT with RF-050; caller transactions are preserved.
    Only valid returns a usable version. No titles, content, paths or metadata
    escape on denial. A result authorizes neither later writes nor searches;
    the consumer must also enforce course membership and recheck at use time.
    pending_verification is B's existing internal fallback, not a new UI state.
    """
    if (not isinstance(owner_id, str) or not owner_id.strip()
            or not isinstance(document_id, str) or not document_id.strip()):
        return CourseMaterialVerification('unauthorized', 'DOCUMENT_UNAVAILABLE')
    connection.execute('SAVEPOINT cm004_material_verify')
    try:
        document = connection.execute(
            'SELECT revision,sha256,status FROM documents WHERE owner_id=? AND id=?',
            (owner_id, document_id)).fetchone()
        if document is None:
            return CourseMaterialVerification('unauthorized', 'DOCUMENT_UNAVAILABLE')
        if (type(expected_revision) is not int or expected_revision < 1
                or not isinstance(expected_sha256, str)
                or not re.fullmatch('[0-9a-f]{64}', expected_sha256)):
            return CourseMaterialVerification('pending_verification', 'LINK_VERSION_INVALID')
        if (document['revision'], document['sha256']) != (expected_revision, expected_sha256):
            return CourseMaterialVerification('document_changed', 'LINK_DOCUMENT_CHANGED')
        checked = verify_knowledge_index(
            connection, owner_id=owner_id, document_id=document_id,
            original_root=original_root, read_metadata=read_metadata)
        if checked.status == 'unavailable':
            return CourseMaterialVerification('pending_verification', checked.reason)
        return CourseMaterialVerification(checked.status, checked.reason, checked.version)
    finally:
        connection.execute('RELEASE SAVEPOINT cm004_material_verify')
