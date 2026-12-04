"""Authenticated RF-016 confirmation and recovery; v23 is a deployment gate."""
from contextlib import contextmanager
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path

from .. import auth
from ..services.documents import document_root
from ..services.notice_candidate_confirmation import (
    ConfirmationError, ConfirmationRequest, OPERATION_KEY_PATTERN, confirm_candidate, read_confirmation,
)
from .common import data
from .form_context import NoStoreRoute

router = APIRouter(route_class=NoStoreRoute)


@contextmanager
def _connection():
    connection = auth.conn()
    try:
        yield connection
    finally:
        if auth.DB != ':memory:':
            connection.close()


@router.post('/api/v1/notice-candidate-sets/{set_id}/candidates/{candidate_id}/confirm')
def confirm(set_id: str, candidate_id: str, body: ConfirmationRequest, user=Depends(auth.current_user)):
    try:
        result = confirm_candidate(_connection, owner_id=user['id'], set_id=set_id,
            candidate_id=candidate_id, request=body.model_dump(), original_root=document_root())
    except ConfirmationError as exc:
        raise HTTPException(exc.status, {'code': exc.code}) from None
    return data(result)


@router.get('/api/v1/notice-candidate-confirmations/{operation_key}')
def receipt(operation_key: Annotated[str, Path(min_length=1, max_length=200,
        pattern=OPERATION_KEY_PATTERN)], user=Depends(auth.current_user)):
    try:
        result = read_confirmation(_connection, owner_id=user['id'], operation_key=operation_key)
    except ConfirmationError as exc:
        raise HTTPException(exc.status, {'code': exc.code}) from None
    return data(result)
