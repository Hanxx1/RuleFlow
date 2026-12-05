"""OpenAPI response declarations for task-scoped Vault operations."""
from typing import Generic, TypeVar

from pydantic import BaseModel


class TaskVaultItem(BaseModel):
    id: str
    name: str
    category: str
    mime: str
    size: int
    created_at: str
    updated_at: str
    content_url: str


class TaskVaultUnlink(BaseModel):
    id: str
    unlinked: bool


class TaskVaultMeta(BaseModel):
    backend_mode: str


Payload = TypeVar("Payload")


class TaskVaultEnvelope(BaseModel, Generic[Payload]):
    data: Payload
    request_id: str
    meta: TaskVaultMeta


class TaskVaultError(BaseModel):
    detail: str


ACCESS_ERRORS = {
    401: {"model": TaskVaultError, "description": "Missing or expired session"},
    404: {"model": TaskVaultError, "description": "Resource unavailable to this account"},
}

LINK_ERRORS = {
    **ACCESS_ERRORS,
    422: {
        "description": "Link the item to the task's Case first, or correct invalid parameters",
        "content": {"application/json": {"schema": {"anyOf": [
            {"$ref": "#/components/schemas/TaskVaultError"},
            {"$ref": "#/components/schemas/HTTPValidationError"},
        ]}}},
    },
}

CONTENT_RESPONSES = {
    **ACCESS_ERRORS,
    200: {
        "description": "Original bytes with the Vault item's stored MIME type",
        "content": {"*/*": {"schema": {"type": "string", "format": "binary"}}},
        "headers": {"Content-Disposition": {
            "description": "inline by default, attachment when download=true",
            "schema": {"type": "string"},
        }},
    },
}
