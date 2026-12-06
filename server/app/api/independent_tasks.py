"""Create user-authored tasks in the v22 task and evidence scope."""
import hashlib
import json
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, StrictBool

from ..auth import conn, current_user
from .common import data, normalize_deadline, stamp

router = APIRouter()


class IndependentTaskCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    operation_id: str = Field(min_length=1, max_length=128)
    title: str = Field(min_length=1, max_length=300)
    deadline: str | None = Field(default=None, min_length=1, max_length=64)
    duration_minutes: int | None = Field(default=None, ge=1, le=1440, strict=True)
    consent: StrictBool


class IndependentTaskReceipt(BaseModel):
    id: str
    operation_id: str


class IndependentTaskCreateResponse(BaseModel):
    data: IndependentTaskReceipt
    request_id: str
    meta: dict[str, str]


class TaskRequestError(BaseModel):
    detail: str


class TaskCreateConflictDetail(BaseModel):
    code: Literal["OPERATION_CONFLICT", "TASK_DELETED"]
    message: str


class TaskCreateConflict(BaseModel):
    detail: TaskCreateConflictDetail


@router.post("/api/v1/tasks", response_model=IndependentTaskCreateResponse, responses={
    401: {"model": TaskRequestError, "description": "需要登录或会话已过期"},
    409: {"model": TaskCreateConflict, "description": "操作标识已用于其他内容，或原操作创建的任务已删除"},
    422: {
        "description": "输入校验失败、未确认保存或截止格式无效",
        "content": {"application/json": {"schema": {"anyOf": [
            {"$ref": "#/components/schemas/TaskRequestError"},
            {"$ref": "#/components/schemas/HTTPValidationError"},
        ]}}},
    },
})
def create_independent_task(body: IndependentTaskCreate, user=Depends(current_user)):
    if not body.consent:
        raise HTTPException(422, "请确认保存独立任务及其填写依据")
    deadline = normalize_deadline(body.deadline)
    inputs = {"title": body.title, "deadline": deadline, "duration_minutes": body.duration_minutes}
    canonical = json.dumps(inputs, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
    owner = user["id"]
    with conn() as db:
        db.execute("BEGIN IMMEDIATE")
        receipt = db.execute(
            """SELECT r.task_id, r.request_sha256, t.id AS current_id
               FROM independent_task_create_receipts r LEFT JOIN tasks t
                 ON t.id=r.task_id AND t.owner_id=r.owner_id AND t.case_id IS NULL
               WHERE r.owner_id=? AND r.operation_key=?""",
            (owner, body.operation_id),
        ).fetchone()
        if receipt is not None:
            if receipt["request_sha256"] != digest:
                raise HTTPException(409, {"code": "OPERATION_CONFLICT", "message": "该操作标识已用于其他任务内容"})
            if receipt["current_id"] is None:
                raise HTTPException(409, {"code": "TASK_DELETED", "message": "原操作创建的任务已删除"})
            return data({"id": receipt["task_id"], "operation_id": body.operation_id})

        task_id = str(uuid.uuid4())
        evidence_id = "block:" + str(uuid.uuid4())
        now = stamp()
        db.execute(
            """INSERT INTO tasks(id,owner_id,case_id,title,status,deadline,duration_minutes,
                                 evidence_ids_json,origin,created_at,updated_at)
               VALUES(?,?,NULL,?,'todo',?,?,'[]','user_input',?,?)""",
            (task_id, owner, body.title, deadline, body.duration_minutes, now, now),
        )
        lines = [f"任务标题：{body.title}"]
        if body.deadline is not None:
            lines.append(f"截止：{body.deadline}")
        if body.duration_minutes is not None:
            lines.append(f"预计耗时：{body.duration_minutes} 分钟")
        db.execute(
            """INSERT INTO evidence(id,owner_id,task_id,case_id,source_kind,source_name,text,locator,created_at)
               VALUES(?,?,?,NULL,'user_input','用户填写独立任务',?,'创建时填写',?)""",
            (evidence_id, owner, task_id, "\n".join(lines), now),
        )
        db.execute("UPDATE tasks SET evidence_ids_json=? WHERE id=? AND owner_id=?",
                   (json.dumps([evidence_id]), task_id, owner))
        db.execute(
            """INSERT INTO independent_task_create_receipts(owner_id,operation_key,request_sha256,task_id,created_at)
               VALUES(?,?,?,?,?)""",
            (owner, body.operation_id, digest, task_id, now),
        )
    return data({"id": task_id, "operation_id": body.operation_id})
