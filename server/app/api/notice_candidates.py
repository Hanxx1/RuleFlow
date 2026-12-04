"""Authenticated, opt-in RF-014 preview; never creates formal business data."""
import os
from contextlib import closing, contextmanager
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.exception_handlers import http_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from pydantic import BaseModel, ConfigDict, Field, StrictStr
from starlette.exceptions import HTTPException as StarletteHTTPException

from .. import auth
from ..ai import AIAnalysis, configured_provider, initialize_notice_tls
from ..services.documents import document_root
from ..services.notice_candidate_service import preview_notice_candidates
from ..services.notice_candidate_validation import CandidateValidationError
from ..services.notice_source_snapshot import SourceSnapshotError
from .common import data


class PreviewRoute(APIRoute):
    def get_route_handler(self):
        original = super().get_route_handler()

        async def protected(request: Request):
            try:
                response = await original(request)
            except RequestValidationError:
                # Pydantic errors can contain the original request; do not echo it.
                response = JSONResponse({'detail': {'code': 'CANDIDATE_INPUT_INVALID',
                    'message': '请核对来源选择、版本和处理授权。'}}, status_code=422)
            except StarletteHTTPException as exc:
                response = await http_exception_handler(request, exc)
            except Exception:
                response = JSONResponse({'detail': {'code': 'CANDIDATE_PREVIEW_FAILED',
                    'message': '多事项预览失败，请核对来源后重试。'}}, status_code=500)
            response.headers['Cache-Control'] = 'no-store'
            return response

        return protected


router = APIRouter(route_class=PreviewRoute)


@router.on_event('startup')
def prepare_notice_tls():
    initialize_notice_tls()


class CandidatePreviewInput(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    expected_revision: int = Field(ge=0)
    source_ids: list[StrictStr] = Field(min_length=1, max_length=20)
    consent: bool


class NoticePreviewReference(BaseModel):
    source_id: str
    content_hash: str
    document_id: str | None
    document_revision: int | None
    line_id: str | None
    quote: str


class NoticePreviewContentReference(BaseModel):
    local_ref: str
    source_ref_index: int


class NoticePreviewCandidate(BaseModel):
    preview_id: str
    kind: Literal['case']
    title: str
    course_id: None
    source_refs: list[NoticePreviewReference]
    content_refs: list[NoticePreviewContentReference]
    analysis: AIAnalysis
    dates: list[dict[str, Any]]
    eligibility: Literal['UNKNOWN']
    review_reasons: list[str]


class NoticePreviewData(BaseModel):
    batch_id: str
    batch_revision: int
    selected_source_ids: list[str]
    persisted: Literal[False]
    candidates: list[NoticePreviewCandidate]


class NoticePreviewEnvelope(BaseModel):
    data: NoticePreviewData
    request_id: str
    meta: dict[str, Any]


class NoticePreviewErrorDetail(BaseModel):
    code: str
    message: str


class NoticePreviewError(BaseModel):
    detail: NoticePreviewErrorDetail


class NoticePreviewAuthError(BaseModel):
    # Existing authentication uses a string detail; preserve that wire format.
    detail: str


_NO_STORE_HEADER = {'Cache-Control': {
    'schema': {'type': 'string', 'const': 'no-store'},
    'description': 'Preview responses and failures are never cached.'}}
_RESPONSES = {200: {'model': NoticePreviewEnvelope, 'headers': _NO_STORE_HEADER}}
for _status, _description in {
    401: 'Authentication required or session expired (existing string detail).',
    404: 'Batch not found or not owned by the authenticated account.',
    409: 'Batch or source changed; read it again before previewing.',
    422: 'Invalid input, consent, source selection, privacy or course capability.',
    429: 'Per-preview model call limit exceeded.',
    500: 'Unexpected preview failure; no model content is disclosed.',
    502: 'CANDIDATE_OUTPUT_INVALID: malformed or ungrounded model output.',
    503: 'Preview disabled or model unavailable.',
    504: 'Absolute preview deadline exceeded; result was not saved.',
}.items():
    _RESPONSES[_status] = {
        'model': NoticePreviewAuthError if _status == 401 else NoticePreviewError,
        'description': _description, 'headers': _NO_STORE_HEADER}


@contextmanager
def source_connection():
    connection = auth.conn()
    # auth's in-memory connection is process-owned (tests); file connections
    # belong to this scope and must close before the Provider request starts.
    if connection is auth._memory_connection:
        yield connection
    else:
        with closing(connection):
            yield connection


def _error(code):
    if code == 'BATCH_NOT_FOUND':
        return 404, 'BATCH_NOT_FOUND', '导入批次不存在。'
    if code in {'IMPORT_BATCH_STALE', 'CANDIDATE_BATCH_STALE', 'CANDIDATE_SOURCE_STALE'}:
        return 409, 'CANDIDATE_SOURCE_STALE', '来源已变化，请重新读取后预览。'
    if code == 'CANDIDATE_DEADLINE_EXCEEDED':
        return 504, code, '预览超时，未保存结果；重新发起会再次调用模型。'
    if code == 'CANDIDATE_ANALYSIS_UNAVAILABLE':
        return 503, code, '模型服务不可用，请稍后重试。'
    if code == 'CANDIDATE_CALL_LIMIT':
        return 429, code, '事项数量超过本次调用上限，请缩小来源范围。'
    if code == 'CANDIDATE_CAPABILITY_UNAVAILABLE':
        return 422, code, '本次输入涉及课程，课程多目标识别尚待接入。'
    if code == 'CANDIDATE_PRIVACY_REVIEW_REQUIRED':
        return 422, code, '来源存在尚不能安全处理的隐私内容，请先核对。'
    if code in {'CANDIDATE_CONSENT_REQUIRED', 'CANDIDATE_SELECTION_INVALID',
                'CANDIDATE_INPUT_LIMIT', 'CANDIDATE_SOURCE_UNAVAILABLE',
                'CANDIDATE_SOURCE_INVALID', 'SOURCE_REFERENCE_INVALID'}:
        return 422, code, '请核对来源选择、内容及本次处理授权。'
    return 502, 'CANDIDATE_OUTPUT_INVALID', '模型结果未通过核验，未保存任何候选。'


@router.post('/api/v1/import-batches/{batch_id}/candidate-previews', responses=_RESPONSES)
def candidate_previews(batch_id: str, body: CandidatePreviewInput, user=Depends(auth.current_user)):
    if (os.getenv('NOTICE_CANDIDATE_PREVIEW_ENABLED') != '1'
            or os.getenv('APP_ENV', '').strip().lower() not in {'development', 'dev', 'test', 'integration'}):
        raise HTTPException(503, {'code': 'CANDIDATE_PREVIEW_DISABLED',
                                 'message': '多事项预览暂未开放。'})
    provider = configured_provider()

    def complete(request, timeout):
        return provider.complete_notice_json(request.system, request.user, timeout_seconds=timeout)

    try:
        result = preview_notice_candidates(source_connection, owner_id=user['id'],
            batch_id=batch_id, expected_revision=body.expected_revision,
            original_root=document_root(), source_ids=tuple(body.source_ids),
            consent=body.consent, complete=complete)
    except (CandidateValidationError, SourceSnapshotError) as exc:
        status, code, message = _error(exc.code)
        raise HTTPException(status, {'code': code, 'message': message}) from None
    return data(result.review_data())
