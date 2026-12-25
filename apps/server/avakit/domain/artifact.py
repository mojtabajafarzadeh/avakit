"""Artifact domain model (docs/architecture.md §۸، تصمیم 004/011)."""
from __future__ import annotations

import time
from dataclasses import dataclass, field
from enum import Enum
from typing import Any


class ArtifactKind(str, Enum):
    AUDIO = "audio"
    TEXT = "text"
    IMAGE = "image"
    PDF = "pdf"


@dataclass
class Artifact:
    id: str
    kind: ArtifactKind
    meta_json: dict[str, Any] = field(default_factory=dict)
    path: str | None = None
    text: str | None = None
    parent_id: str | None = None
    engine_id: str | None = None
    created_at: float = field(default_factory=time.time)

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "kind": self.kind.value,
            "path": self.path,
            "text": self.text,
            "meta": self.meta_json,
            "parent_id": self.parent_id,
            "engine_id": self.engine_id,
            "created_at": self.created_at,
        }
