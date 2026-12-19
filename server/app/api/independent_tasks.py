"""Create and edit user-authored tasks in the v22 task and evidence scope."""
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


def write_input_evidence(db, evidence_id, owner, task_id, title, deadline, duration, locator, now):
    lines = [f"任务标题：{title}"]
    if deadline is not None:
        lines.append(f"截止：{deadline}")
    if duration is not None:
        lines.append(f"预计耗时：{duration} 分钟")
    db.execute(
        """INSERT INTO evidence(id,owner_id,task_id,case_id,source_kind,source_name,text,locator,created_at)
           VALUES(?,?,?,NULL,'user_input','用户填写独立任务',?,?,?)""",
        (evidence_id, owner, task_id, "\n".join(lines), locator, now),
    )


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


TASK_VALIDATION_CONTENT = {"application/json": {"schema": {"anyOf": [
    {"$ref": "#/components/schemas/TaskRequestError"},
    {"$ref": "#/components/schemas/HTTPValidationError"},
]}}}


@router.post("/api/v1/tasks", response_model=IndependentTaskCreateResponse, responses={
    401: {"model": TaskRequestError, "description": "需要登录或会话已过期"},
    409: {"model": TaskCreateConflict, "description": "操作标识已用于其他内容，或原操作创建的任务已删除"},
    422: {
        "description": "输入校验失败、未确认保存或截止格式无效",
        "content": TASK_VALIDATION_CONTENT,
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
        write_input_evidence(db, evidence_id, owner, task_id, body.title, body.deadline,
                             body.duration_minutes, "创建时填写", now)
        db.execute("UPDATE tasks SET evidence_ids_json=? WHERE id=? AND owner_id=?",
                   (json.dumps([evidence_id]), task_id, owner))
        db.execute(
            """INSERT INTO independent_task_create_receipts(owner_id,operation_key,request_sha256,task_id,created_at)
               VALUES(?,?,?,?,?)""",
            (owner, body.operation_id, digest, task_id, now),
        )
    return data({"id": task_id, "operation_id": body.operation_id})


class IndependentTaskEdit(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    expected_revision: int = Field(ge=1, strict=True)
    consent: StrictBool
    title: str | None = Field(default=None, min_length=1, max_length=300)
    deadline: str | None = Field(default=None, min_length=1, max_length=64)
    duration_minutes: int | None = Field(default=None, ge=1, le=1440, strict=True)


class IndependentTaskContent(BaseModel):
    id: str
    title: str
    deadline: str | None
    duration_minutes: int | None
    content_revision: int
    evidence_ids: list[str]


class IndependentTaskContentResponse(BaseModel):
    data: IndependentTaskContent
    request_id: str
    meta: dict[str, str]


class TaskEvidenceReviewDetail(BaseModel):
    code: Literal["EVIDENCE_NEEDS_REVIEW"]
    message: str


class TaskRevisionConflictDetail(BaseModel):
    code: Literal["REVISION_CONFLICT"]
    message: str
    current_revision: int


class TaskScheduleConflictDetail(BaseModel):
    code: Literal["TASK_SCHEDULE_CONFLICT"]
    message: str
    schedule_item_ids: list[str]


class TaskContentReadConflict(BaseModel):
    detail: TaskEvidenceReviewDetail


class TaskContentEditConflict(BaseModel):
    detail: TaskEvidenceReviewDetail | TaskRevisionConflictDetail | TaskScheduleConflictDetail = Field(discriminator="code")


TASK_CONTENT_ACCESS_ERRORS = {
    401: {"model": TaskRequestError, "description": "需要登录或会话已过期"},
    404: {"model": TaskRequestError, "description": "独立任务不存在或不可访问"},
}


def independent_task(db, owner, task_id):
    task = db.execute(
        """SELECT id, title, deadline, duration_minutes, content_revision, evidence_ids_json
           FROM tasks WHERE id=? AND owner_id=? AND case_id IS NULL AND origin='user_input'""",
        (task_id, owner),
    ).fetchone()
    if task is None:
        raise HTTPException(404, "独立任务不存在")
    invalid_refs = {"code": "EVIDENCE_NEEDS_REVIEW", "message": "任务依据待核对"}
    try:
        ids = json.loads(task["evidence_ids_json"])
    except (ValueError, TypeError):
        raise HTTPException(409, invalid_refs) from None
    if not isinstance(ids, list) or not ids or not all(isinstance(ref, str) for ref in ids):
        raise HTTPException(409, invalid_refs)
    refs = db.execute(
        """SELECT e.id, e.source_name FROM json_each(?) r JOIN evidence e ON e.id=r.value
           WHERE e.owner_id=? AND e.task_id=? AND e.case_id IS NULL AND e.source_kind='user_input'
           ORDER BY r.key""",
        (task["evidence_ids_json"], owner, task_id),
    ).fetchall()
    if len(refs) != len(ids):
        raise HTTPException(409, invalid_refs)
    return task, refs


def content_response(task):
    return data(IndependentTaskContent(
        id=task["id"], title=task["title"], deadline=task["deadline"],
        duration_minutes=task["duration_minutes"], content_revision=task["content_revision"],
        evidence_ids=json.loads(task["evidence_ids_json"]),
    ))


@router.get("/api/v1/tasks/{task_id}/content", response_model=IndependentTaskContentResponse, responses={
    **TASK_CONTENT_ACCESS_ERRORS,
    409: {"model": TaskContentReadConflict, "description": "任务依据待核对"},
})
def get_independent_task_content(task_id: str, user=Depends(current_user)):
    with conn() as db:
        task, _ = independent_task(db, user["id"], task_id)
        return content_response(task)


@router.patch("/api/v1/tasks/{task_id}/content", response_model=IndependentTaskContentResponse, responses={
    **TASK_CONTENT_ACCESS_ERRORS,
    409: {"model": TaskContentEditConflict, "description": "任务依据待核对、内容版本已变化或已有正式安排"},
    422: {
        "description": "字段校验失败、未确认保存、缺少修改字段、标题为空或截止格式无效",
        "content": TASK_VALIDATION_CONTENT,
    },
})
def edit_independent_task_content(task_id: str, body: IndependentTaskEdit, user=Depends(current_user)):
    changes = body.model_dump(exclude_unset=True, exclude={"expected_revision", "consent"})
    if not body.consent or not changes:
        raise HTTPException(422, "请提供要编辑的字段并确认保存")
    if "title" in changes and body.title is None:
        raise HTTPException(422, "任务标题不能为空")
    if "deadline" in changes:
        changes["deadline"] = normalize_deadline(body.deadline)

    owner = user["id"]
    with conn() as db:
        db.execute("BEGIN IMMEDIATE")
        task, active_refs = independent_task(db, owner, task_id)
        if task["content_revision"] != body.expected_revision:
            raise HTTPException(409, {"code": "REVISION_CONFLICT", "message": "任务内容已变化，请重新读取",
                                      "current_revision": task["content_revision"]})
        changed_fields = {field for field, value in changes.items() if task[field] != value}
        if not changed_fields:
            return content_response(task)
        if changed_fields & {"deadline", "duration_minutes"}:
            items = db.execute(
                "SELECT id FROM schedule_items WHERE owner_id=? AND task_id=? ORDER BY starts_at,id",
                (owner, task_id),
            ).fetchall()
            if items:
                raise HTTPException(409, {"code": "TASK_SCHEDULE_CONFLICT", "message": "请先处理该任务的正式安排",
                                          "schedule_item_ids": [item["id"] for item in items]})

        updated = {**dict(task), **changes}
        revision = task["content_revision"] + 1
        now = stamp()
        ref = "block:" + str(uuid.uuid4())
        write_input_evidence(db, ref, owner, task_id, updated["title"],
                             body.deadline if "deadline" in changed_fields else updated["deadline"],
                             updated["duration_minutes"], f"内容版本 {revision}", now)
        # Replace the prior input snapshot. Its evidence row stays available to historical references.
        # Keep other active task evidence, e.g. independently attached planning evidence.
        refs = [r["id"] for r in active_refs if r["source_name"] != "用户填写独立任务"]
        db.execute(
            """UPDATE tasks SET title=?, deadline=?, duration_minutes=?, evidence_ids_json=?,
                                content_revision=?, updated_at=? WHERE id=? AND owner_id=?""",
            (updated["title"], updated["deadline"], updated["duration_minutes"],
             json.dumps([ref, *refs]), revision, now, task_id, owner),
        )
        edited, _ = independent_task(db, owner, task_id)
        return content_response(edited)
