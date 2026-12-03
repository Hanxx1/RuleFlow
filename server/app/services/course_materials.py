"""CM-004 domain service for an injected SQLite repository.

The caller supplies an isolated connection and creates these draft tables explicitly.
Public migrations and HTTP wiring are coordinated separately.
"""

import hashlib
import json
import sqlite3
from contextlib import contextmanager
from collections.abc import Callable

from .knowledge import search as search_knowledge
from .course_material_verification import CourseMaterialVerification, inspect_course_material_version


class CourseMaterialError(Exception):
    def __init__(self, code: str):
        self.code = code
        super().__init__(code)


def initialize_repository(db: sqlite3.Connection) -> None:
    db.executescript("""
        CREATE TABLE IF NOT EXISTS cm_course_scopes (
            owner_id TEXT NOT NULL, course_id TEXT NOT NULL, revision INTEGER NOT NULL,
            active INTEGER NOT NULL, PRIMARY KEY(owner_id, course_id)
        );
        CREATE TABLE IF NOT EXISTS cm_material_links (
            owner_id TEXT NOT NULL, course_id TEXT NOT NULL, document_id TEXT NOT NULL,
            document_revision INTEGER NOT NULL, document_sha256 TEXT NOT NULL,
            PRIMARY KEY(owner_id, course_id, document_id),
            FOREIGN KEY(owner_id, course_id) REFERENCES cm_course_scopes(owner_id, course_id)
        );
        CREATE TABLE IF NOT EXISTS cm_material_receipts (
            owner_id TEXT NOT NULL, operation_key TEXT NOT NULL, request_hash TEXT NOT NULL,
            result_json TEXT NOT NULL, PRIMARY KEY(owner_id, operation_key)
        );
    """)


class CourseMaterials:
    def __init__(self, db: sqlite3.Connection, owner_id: str,
                 original_probe: Callable[[str, str, str], str] | None = None,
                 index_version: Callable[[str, str], tuple[int, str] | None] | None = None,
                 index_saved: Callable[[sqlite3.Connection, str, str], None] | None = None,
                 *, version_verifier: Callable[[str, int, str], CourseMaterialVerification] | None = None):
        self.db = db
        self.owner_id = owner_id
        self.original_probe = original_probe
        self.index_version = index_version
        self.index_saved = index_saved
        self.version_verifier = version_verifier

    @classmethod
    def verified(cls, db, owner_id, *, original_root, read_metadata=None, index_saved=None):
        """Bind the complete C verifier to this authenticated owner's connection.

        The host supplies the trusted file root/metadata reader, never request data.
        Missing metadata stays unknown; this factory does not create formal tables.
        """
        def verify(document_id, revision, sha256):
            return inspect_course_material_version(
                db, owner_id=owner_id, document_id=document_id,
                expected_revision=revision, expected_sha256=sha256,
                original_root=original_root, read_metadata=read_metadata)
        return cls(db, owner_id, index_saved=index_saved, version_verifier=verify)

    def register(self, course_id: str) -> dict:
        with self.db:
            self.db.execute("""INSERT OR IGNORE INTO cm_course_scopes VALUES (?, ?, 0, 1)""",
                            (self.owner_id, course_id))
        return self.scope(course_id)

    def scope(self, course_id: str) -> dict:
        row = self.db.execute("""SELECT revision, active FROM cm_course_scopes
            WHERE owner_id=? AND course_id=?""", (self.owner_id, course_id)).fetchone()
        if row is None:
            raise CourseMaterialError('COURSE_SCOPE_UNAVAILABLE')
        return {'course_id': course_id, 'scope_revision': row['revision'], 'active': bool(row['active'])}

    def receipt(self, operation_key: str) -> dict | None:
        row = self.db.execute("""SELECT result_json FROM cm_material_receipts
            WHERE owner_id=? AND operation_key=?""", (self.owner_id, operation_key)).fetchone()
        return json.loads(row['result_json']) if row else None

    def query_operation(self, operation_key: str) -> dict:
        return self.receipt(operation_key) or {'status': 'unknown'}

    def _document(self, document_id: str):
        row = self.db.execute("""SELECT revision, sha256, status FROM documents
            WHERE owner_id=? AND id=?""", (self.owner_id, document_id)).fetchone()
        if row is None:
            raise CourseMaterialError('MATERIAL_UNAVAILABLE')
        return row

    def _write(self, operation_key: str, request: dict, expected_revision: int, course_id: str,
               action: Callable[[sqlite3.Row], dict], *, active: bool | None = None) -> dict:
        digest = hashlib.sha256(json.dumps(request, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
        self.db.execute('BEGIN IMMEDIATE')
        try:
            prior = self.db.execute("""SELECT request_hash, result_json FROM cm_material_receipts
                WHERE owner_id=? AND operation_key=?""", (self.owner_id, operation_key)).fetchone()
            if prior:
                if prior['request_hash'] != digest:
                    raise CourseMaterialError('OPERATION_KEY_CONFLICT')
                result = json.loads(prior['result_json'])
                self.db.commit()
                return result
            scope = self.db.execute("""SELECT revision, active FROM cm_course_scopes
                WHERE owner_id=? AND course_id=?""", (self.owner_id, course_id)).fetchone()
            if scope is None:
                raise CourseMaterialError('COURSE_SCOPE_UNAVAILABLE')
            if scope['revision'] != expected_revision:
                raise CourseMaterialError('COURSE_SCOPE_STALE')
            if not scope['active'] and active is not True:
                raise CourseMaterialError('COURSE_SCOPE_INACTIVE')
            outcome = action(scope)
            next_revision = expected_revision + 1
            self.db.execute("""UPDATE cm_course_scopes SET revision=?, active=?
                WHERE owner_id=? AND course_id=?""",
                (next_revision, int(scope['active'] if active is None else active), self.owner_id, course_id))
            result = {'course_id': course_id, 'scope_revision': next_revision, **outcome}
            self.db.execute("""INSERT INTO cm_material_receipts VALUES (?, ?, ?, ?)""",
                            (self.owner_id, operation_key, digest, json.dumps(result)))
            self.db.commit()
            return result
        except Exception:
            self.db.rollback()
            raise

    def link(self, course_id: str, document_id: str, revision: int, sha256: str,
             expected_revision: int, operation_key: str) -> dict:
        request = dict(action='link', course_id=course_id, document_id=document_id,
                       revision=revision, sha256=sha256, expected_revision=expected_revision)

        def apply(_scope):
            document = self._document(document_id)
            if document['status'] != 'parsed' or (document['revision'], document['sha256']) != (revision, sha256):
                raise CourseMaterialError('DOCUMENT_CHANGED')
            if self.verify(document_id, revision, sha256) != 'valid':
                raise CourseMaterialError('MATERIAL_PENDING_VERIFICATION')
            existing = self.db.execute("""SELECT 1 FROM cm_material_links
                WHERE owner_id=? AND course_id=? AND document_id=?""",
                (self.owner_id, course_id, document_id)).fetchone()
            if existing:
                raise CourseMaterialError('MATERIAL_ALREADY_LINKED')
            self.db.execute("""INSERT INTO cm_material_links VALUES (?, ?, ?, ?, ?)""",
                            (self.owner_id, course_id, document_id, revision, sha256))
            return {'changed_document_ids': [document_id], 'status': 'success'}

        return self._write(operation_key, request, expected_revision, course_id, apply)

    def unlink(self, course_id: str, document_id: str, expected_revision: int, operation_key: str) -> dict:
        request = dict(action='unlink', course_id=course_id, document_id=document_id,
                       expected_revision=expected_revision)

        def apply(_scope):
            removed = self.db.execute("""DELETE FROM cm_material_links
                WHERE owner_id=? AND course_id=? AND document_id=?""",
                (self.owner_id, course_id, document_id)).rowcount
            return {'changed_document_ids': [document_id] if removed else [], 'status': 'success'}

        return self._write(operation_key, request, expected_revision, course_id, apply)

    def deactivate(self, course_id: str, expected_revision: int, operation_key: str) -> dict:
        request = dict(action='deactivate', course_id=course_id, expected_revision=expected_revision)

        def apply(_scope):
            rows = self.db.execute("""SELECT document_id, document_revision, document_sha256
                FROM cm_material_links WHERE owner_id=? AND course_id=? ORDER BY document_id""",
                (self.owner_id, course_id)).fetchall()
            self.db.execute("""DELETE FROM cm_material_links WHERE owner_id=? AND course_id=?""",
                            (self.owner_id, course_id))
            return {'changed_links': [dict(row) for row in rows], 'status': 'success'}

        return self._write(operation_key, request, expected_revision, course_id, apply, active=False)

    def restore(self, course_id: str, deleted_operation_key: str, expected_revision: int,
                operation_key: str) -> dict:
        request = dict(action='restore', course_id=course_id, deleted_operation_key=deleted_operation_key,
                       expected_revision=expected_revision)

        def apply(scope):
            if scope['active']:
                raise CourseMaterialError('COURSE_SCOPE_ACTIVE')
            deleted = self.receipt(deleted_operation_key)
            if (not deleted or deleted['course_id'] != course_id or 'changed_links' not in deleted
                    or deleted.get('scope_revision') != scope['revision']):
                raise CourseMaterialError('DELETE_RECEIPT_UNAVAILABLE')
            restored, pending = [], []
            for link in deleted['changed_links']:
                document_id = link['document_id']
                state = self.verify(document_id, link['document_revision'], link['document_sha256'])
                if state != 'valid':
                    pending.append({'document_id': document_id, 'status': state})
                    continue
                self.db.execute("""INSERT INTO cm_material_links VALUES (?, ?, ?, ?, ?)""",
                                (self.owner_id, course_id, document_id,
                                 link['document_revision'], link['document_sha256']))
                restored.append(document_id)
            return {'changed_document_ids': restored, 'pending': pending, 'status': 'success'}

        return self._write(operation_key, request, expected_revision, course_id, apply, active=True)

    def verify(self, document_id: str, revision: int, sha256: str) -> str:
        if self.version_verifier is not None:
            return self.version_verifier(document_id, revision, sha256).status
        try:
            document = self._document(document_id)
        except CourseMaterialError:
            return 'unauthorized'
        if (document['revision'], document['sha256']) != (revision, sha256):
            return 'document_changed'
        if document['status'] != 'parsed':
            return 'pending_verification'
        if self.original_probe is None or self.index_version is None:
            return 'pending_verification'
        original = self.original_probe(self.owner_id, document_id, sha256)
        if original == 'offline':
            return 'pending_offline'
        if original == 'missing':
            return 'original_missing'
        if original != 'valid':
            return 'pending_verification'
        knowledge = self.db.execute("""SELECT id FROM knowledge_documents
            WHERE owner_id=? AND document_id=? AND status='indexed'""",
            (self.owner_id, document_id)).fetchone()
        if knowledge is None:
            return 'index_missing'
        indexed = self.index_version(self.owner_id, document_id)
        if indexed is None:
            return 'index_version_unknown'
        if indexed != (revision, sha256):
            return 'document_changed'
        return 'valid'

    @contextmanager
    def _read_snapshot(self):
        # A nested SAVEPOINT preserves caller transactions. Authorization,
        # version checks and chunk reads must all observe the same SQLite view.
        self.db.execute('SAVEPOINT cm004_course_read')
        try:
            yield
        except BaseException:
            self.db.execute('ROLLBACK TO SAVEPOINT cm004_course_read')
            raise
        finally:
            self.db.execute('RELEASE SAVEPOINT cm004_course_read')

    def list_course(self, course_id: str) -> list[dict]:
        with self._read_snapshot():
            self.scope(course_id)
            rows = self.db.execute("""SELECT document_id, document_revision, document_sha256
                FROM cm_material_links WHERE owner_id=? AND course_id=? ORDER BY document_id""",
                (self.owner_id, course_id)).fetchall()
            return [{'document_id': row['document_id'],
                     'status': self.verify(row['document_id'], row['document_revision'], row['document_sha256'])}
                    for row in rows]

    def search(self, course_id: str, query: str, top_k: int = 5) -> dict:
        with self._read_snapshot():
            scope = self.scope(course_id)
            if not scope['active']:
                raise CourseMaterialError('COURSE_SCOPE_INACTIVE')
            valid_ids = [row['document_id'] for row in self.list_course(course_id) if row['status'] == 'valid']
            return search_knowledge(self.db, self.owner_id, query, top_k, document_ids=valid_ids)

    def execute_import(self, *, candidate_id: str, candidate_revision: int, course_id: str,
                       document_id: str, document_revision: int, document_sha256: str,
                       expected_revision: int, operation_key: str, mode: str) -> dict:
        if mode not in {'existing', 'index_saved'}:
            raise CourseMaterialError('IMPORT_MODE_INVALID')
        request = dict(action='import', candidate_id=candidate_id, candidate_revision=candidate_revision,
                       course_id=course_id, document_id=document_id, document_revision=document_revision,
                       document_sha256=document_sha256, expected_revision=expected_revision, mode=mode)

        def apply(_scope):
            document = self._document(document_id)
            if (document['revision'], document['sha256'], document['status']) != (
                    document_revision, document_sha256, 'parsed'):
                raise CourseMaterialError('DOCUMENT_CHANGED')
            if mode == 'index_saved':
                if self.index_saved is None:
                    raise CourseMaterialError('INDEX_EXECUTOR_UNAVAILABLE')
                self.index_saved(self.db, self.owner_id, document_id)
            if self.verify(document_id, document_revision, document_sha256) != 'valid':
                raise CourseMaterialError('MATERIAL_PENDING_VERIFICATION')
            if self.db.execute("""SELECT 1 FROM cm_material_links
                WHERE owner_id=? AND course_id=? AND document_id=?""",
                (self.owner_id, course_id, document_id)).fetchone():
                raise CourseMaterialError('MATERIAL_ALREADY_LINKED')
            self.db.execute("""INSERT INTO cm_material_links VALUES (?, ?, ?, ?, ?)""",
                            (self.owner_id, course_id, document_id, document_revision, document_sha256))
            return {'changed_document_ids': [document_id], 'candidate_id': candidate_id,
                    'candidate_revision': candidate_revision, 'status': 'success'}

        return self._write(operation_key, request, expected_revision, course_id, apply)
