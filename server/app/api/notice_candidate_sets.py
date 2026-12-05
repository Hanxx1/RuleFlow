"""Authenticated saved-candidate recovery and draft editing. No model calls."""
from contextlib import contextmanager, nullcontext
import json

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.exception_handlers import http_exception_handler
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from pydantic import BaseModel, ConfigDict, Field
from starlette.exceptions import HTTPException as StarletteHTTPException

from .. import auth
from ..services.documents import document_root
from ..services.notice_candidate_storage import (
    _Decision, read_candidate_set, read_latest_candidate_set, save_candidate_decision,
)
from ..services.notice_candidate_validation import CandidateValidationError
from ..services.notice_source_snapshot import SourceSnapshotError
from .common import data


class CandidateRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def safe(request: Request):
            try:
                response = await handler(request)
            except RequestValidationError:
                # Pydantic's default response echoes invalid input, including
                # private draft titles and request bodies. Return only a code.
                response = JSONResponse(status_code=422, content={
                    'detail': {'code': 'CANDIDATE_DECISION_INVALID'}})
            except StarletteHTTPException as exc:
                response = await http_exception_handler(request, exc)
            except Exception:
                # Preserve no-store even on unexpected failures; never expose
                # private source paths, draft input or database error messages.
                response = JSONResponse(status_code=500, content={
                    'detail': {'code': 'CANDIDATE_INTERNAL_ERROR'}})
            response.headers['Cache-Control'] = 'no-store'
            return response

        return safe


router = APIRouter(route_class=CandidateRoute)


class DecisionInput(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    expected_decision_revision: int = Field(ge=0)
    decision: _Decision


@contextmanager
def connection_scope():
    connection = auth.conn()
    try:
        yield connection
    finally:
        if auth.DB != ':memory:':
            connection.close()


def _error(exc):
    code = exc.code
    if code in {'BATCH_NOT_FOUND', 'CANDIDATE_SET_NOT_FOUND', 'CANDIDATE_NOT_FOUND',
                'CANDIDATE_TARGET_NOT_FOUND'}:
        status = 404
    elif code in {'CANDIDATE_DECISION_INVALID', 'CANDIDATE_SOURCE_INVALID'}:
        status = 422
    else:
        status = 409
    raise HTTPException(status, {'code': code}) from None


def _project(connection, owner, saved):
    if saved is None:
        return None
    # Explicit DTO: no owner, full source snapshots, private filenames or paths.
    result = {key: saved[key] for key in ('id', 'batch_id', 'analysis_version',
        'batch_revision', 'snapshot_sha256', 'created_at', 'persisted',
        'review_required', 'review_reasons')}
    has_receipts = connection.execute("SELECT 1 FROM sqlite_master WHERE type='table' "
        "AND name='notice_candidate_confirmations'").fetchone() is not None
    result['candidates'] = []
    for item in saved['candidates']:
        candidate = item['candidate']
        public = {key: candidate[key] for key in ('kind', 'title', 'course_id',
            'eligibility', 'source_refs', 'quoted_sources', 'review_reasons')}
        public['summary'] = candidate['analysis'].get('summary', '')
        public['references'] = [{
            'source_ref': quote['source_ref'], 'quote': quote['quote'],
            **{key: saved['source_snapshot']['refs'][quote['source_ref']][key]
               for key in ('source_id', 'document_id', 'line_id')},
        } for quote in candidate['quoted_sources']]
        receipt = None
        if has_receipts:
            row = connection.execute('SELECT response_json FROM notice_candidate_confirmations '
                'WHERE owner_id=? AND set_id=? AND candidate_id=?',
                (owner, saved['id'], item['id'])).fetchone()
            if row:
                stored = json.loads(row[0])
                receipt = {key: stored[key] for key in ('action', 'case_id')}
        result['candidates'].append({'id': item['id'], 'candidate': public,
            'decision_revision': item['decision_revision'], 'decision': item['decision'],
            'confirmation': receipt})
    return result


def _read(owner, *, batch_id=None, set_id=None):
    with connection_scope() as connection:
        connection.execute('SAVEPOINT candidate_public_read')
        try:
            kwargs = dict(owner_id=owner, original_root=document_root())
            factory = lambda: nullcontext(connection)
            saved = (read_latest_candidate_set(factory, batch_id=batch_id, **kwargs)
                     if batch_id is not None else read_candidate_set(factory, set_id=set_id, **kwargs))
            return _project(connection, owner, saved)
        except (CandidateValidationError, SourceSnapshotError) as exc:
            _error(exc)
        finally:
            connection.execute('RELEASE SAVEPOINT candidate_public_read')


@router.get('/api/v1/import-batches/{batch_id}/candidate-sets/latest')
def latest(batch_id: str, user=Depends(auth.current_user)):
    return data(_read(user['id'], batch_id=batch_id))


@router.get('/api/v1/notice-candidate-sets/{set_id}')
def historical(set_id: str, user=Depends(auth.current_user)):
    return data(_read(user['id'], set_id=set_id))


@router.put('/api/v1/notice-candidate-sets/{set_id}/candidates/{candidate_id}/decision')
def decision(set_id: str, candidate_id: str, body: DecisionInput, user=Depends(auth.current_user)):
    try:
        result = save_candidate_decision(connection_scope, owner_id=user['id'], set_id=set_id,
            candidate_id=candidate_id, expected_decision_revision=body.expected_decision_revision,
            decision=body.decision.model_dump(), original_root=document_root())
    except (CandidateValidationError, SourceSnapshotError) as exc:
        _error(exc)
    return data(result)
