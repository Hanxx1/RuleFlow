"""Internal RF-050 read-only verification; no route, migration or backfill.

The authenticated host supplies identity, original_root and an optional trusted
metadata reader. That reader must use the supplied connection without writes,
commit, network access or client/model-provided metadata. A matching legacy
index is never promoted to versioned without an actual build-time record.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
import hashlib
import json
import re
from typing import Callable, Literal

from .documents import content_path
from .file_validation import DocumentError
from .knowledge import chunk_lines


ALGORITHM_VERSION = 'local-tfidf-bigram-1'
_MAX_ORIGINAL_BYTES = 20 * 1024 * 1024


@dataclass(frozen=True)
class IndexMetadata:
    owner_id: str
    knowledge_id: str
    document_revision: int
    document_sha256: str
    algorithm_version: str
    indexed_at: str


@dataclass(frozen=True)
class IndexVerification:
    status: Literal['valid', 'unavailable', 'original_missing', 'document_changed',
                    'index_missing', 'index_version_unknown']
    reason: str
    # Expose a usable version only after every check, never on partial success.
    version: tuple[int, str] | None = None


def _original(connection, owner_id, document_id, root):
    document = connection.execute(
        'SELECT revision,sha256,size,status FROM documents WHERE owner_id=? AND id=?',
        (owner_id, document_id)).fetchone()
    if document is None:
        return None, IndexVerification('unavailable', 'DOCUMENT_UNAVAILABLE')
    if document['status'] != 'parsed':
        return None, IndexVerification('unavailable', 'DOCUMENT_NOT_PARSED')
    if (type(document['revision']) is not int or document['revision'] < 1
            or not isinstance(document['sha256'], str)
            or not re.fullmatch('[0-9a-f]{64}', document['sha256'])):
        return None, IndexVerification('unavailable', 'DOCUMENT_VERSION_INVALID')
    digest = hashlib.sha256()
    size = 0
    try:
        with content_path(root, owner_id, document_id).open('rb') as original:
            while block := original.read(1024 * 1024):
                size += len(block)
                if size > _MAX_ORIGINAL_BYTES:
                    return None, IndexVerification('document_changed', 'ORIGINAL_SIZE_EXCEEDED')
                digest.update(block)
    except DocumentError:
        return None, IndexVerification('unavailable', 'DOCUMENT_KEY_INVALID')
    except OSError:
        return None, IndexVerification('original_missing', 'ORIGINAL_UNAVAILABLE')
    if size != document['size'] or digest.hexdigest() != document['sha256']:
        return None, IndexVerification('document_changed', 'ORIGINAL_CONTENT_CHANGED')
    return document, None


def _metadata_valid(metadata, owner_id, knowledge_id):
    if not isinstance(metadata, IndexMetadata):
        return False
    if (metadata.owner_id != owner_id or metadata.knowledge_id != knowledge_id
            or type(metadata.document_revision) is not int or metadata.document_revision < 1
            or not isinstance(metadata.document_sha256, str)
            or not re.fullmatch('[0-9a-f]{64}', metadata.document_sha256)
            or metadata.algorithm_version != ALGORITHM_VERSION
            or not isinstance(metadata.indexed_at, str)):
        return False
    try:
        return datetime.fromisoformat(metadata.indexed_at).utcoffset() is not None
    except ValueError:
        return False


def verify_knowledge_index(connection, *, owner_id: str, document_id: str,
                           original_root, read_metadata: Callable | None = None) -> IndexVerification:
    """Check an owned index in one DB read view, without changing any rows.

    Metadata is an internal trusted persistence seam, not an approved HTTP DTO.
    No default reader is registered before migration 25 is approved/installed.
    The returned version is not permission to write or a guarantee that sources
    remain unchanged after this function returns. Parsed rows remain trusted
    parser output; this function does not rerun OCR or validate its semantics.
    """
    if (not isinstance(owner_id, str) or not owner_id
            or not isinstance(document_id, str) or not document_id):
        return IndexVerification('unavailable', 'DOCUMENT_UNAVAILABLE')
    connection.execute('SAVEPOINT rf050_index_verify')
    try:
        document, failure = _original(connection, owner_id, document_id, original_root)
        if failure:
            return failure
        knowledge = connection.execute(
            'SELECT id,status FROM knowledge_documents WHERE owner_id=? AND document_id=?',
            (owner_id, document_id)).fetchone()
        if knowledge is None or knowledge['status'] != 'indexed':
            return IndexVerification('index_missing', 'INDEX_UNAVAILABLE')
        if read_metadata is None:
            return IndexVerification('index_version_unknown', 'INDEX_METADATA_UNAVAILABLE')
        metadata = read_metadata(connection, owner_id, knowledge['id'])
        if metadata is None:
            return IndexVerification('index_version_unknown', 'INDEX_METADATA_UNAVAILABLE')
        if not _metadata_valid(metadata, owner_id, knowledge['id']):
            return IndexVerification('index_version_unknown', 'INDEX_METADATA_INVALID')
        if (metadata.document_revision, metadata.document_sha256) != (document['revision'], document['sha256']):
            return IndexVerification('document_changed', 'INDEX_DOCUMENT_CHANGED')
        lines = [dict(row) for row in connection.execute(
            'SELECT id,text,page FROM document_lines WHERE owner_id=? AND document_id=? '
            'ORDER BY line_number LIMIT 5001', (owner_id, document_id))]
        if not lines or len(lines) > 5000 or sum(len(row['text']) for row in lines) > 500000:
            return IndexVerification('index_version_unknown', 'INDEX_SOURCE_INVALID')
        expected = chunk_lines(lines)
        chunks = connection.execute(
            'SELECT chunk_index,text,line_ids_json,page,index_version FROM knowledge_chunks '
            'WHERE owner_id=? AND knowledge_id=? ORDER BY chunk_index,id LIMIT 5001',
            (owner_id, knowledge['id'])).fetchall()
        if not chunks:
            return IndexVerification('index_missing', 'INDEX_CHUNKS_UNAVAILABLE')
        if len(chunks) != len(expected):
            return IndexVerification('index_version_unknown', 'INDEX_CONTENT_MISMATCH')
        for index, (actual, source) in enumerate(zip(chunks, expected, strict=True)):
            try:
                refs = json.loads(actual['line_ids_json'])
            except (ValueError, TypeError):
                return IndexVerification('index_version_unknown', 'INDEX_CONTENT_MISMATCH')
            if (actual['chunk_index'] != index or actual['text'] != source['text']
                    or refs != source['line_ids'] or actual['page'] != source['page']
                    or actual['index_version'] != ALGORITHM_VERSION):
                return IndexVerification('index_version_unknown', 'INDEX_CONTENT_MISMATCH')
        _, failure = _original(connection, owner_id, document_id, original_root)
        if failure:
            return failure
        return IndexVerification('valid', 'INDEX_VERIFIED',
                                 (metadata.document_revision, metadata.document_sha256))
    finally:
        connection.execute('RELEASE SAVEPOINT rf050_index_verify')
