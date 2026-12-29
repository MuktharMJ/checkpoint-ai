"""Pydantic schemas for the Spoiler-Aware AI Companion API."""

from typing import Literal

from pydantic import BaseModel, Field


class CompanionMessage(BaseModel):
    """Single conversation turn; strictly rejects system/developer roles from clients."""

    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=2000)


class CompanionGameContext(BaseModel):
    """Selected game metadata provided by the client (treated as untrusted)."""

    id: int = Field(..., ge=1)
    name: str = Field(..., min_length=1, max_length=160)
    release_year: int | None = None
    genres: list[str] = Field(default_factory=list, max_length=8)
    platforms: list[str] = Field(default_factory=list, max_length=12)
    status: Literal["playing", "completed", "backlog", "dropped"] = "playing"


class CompanionCheckpointEntry(BaseModel):
    """Recorded checkpoint data (treated as untrusted user data)."""

    chapter: str | None = Field(default=None, max_length=120)
    mission: str | None = Field(default=None, max_length=160)
    location: str | None = Field(default=None, max_length=160)
    user_note: str | None = Field(default=None, max_length=1500)
    recorded_at: str | None = Field(default=None, max_length=64)


class CompanionChatRequest(BaseModel):
    """Request payload for companion chat (defaults to strict spoiler protection)."""

    game: CompanionGameContext
    latest_checkpoint: CompanionCheckpointEntry | None = None
    recent_checkpoints: list[CompanionCheckpointEntry] = Field(default_factory=list, max_length=5)
    messages: list[CompanionMessage] = Field(..., min_length=1, max_length=12)
    spoiler_mode: Literal["strict", "standard"] = "strict"
    hint_level: Literal["nudge", "guided", "direct"] = "nudge"
    stream: bool = True


class CompanionUsage(BaseModel):
    """Token and estimated-cost accounting for a companion response."""

    prompt_tokens: int = 0
    completion_tokens: int = 0
    reasoning_tokens: int = 0
    embedding_tokens: int = 0
    total_tokens: int = 0
    estimated_cost_usd: float = 0.0


class CompanionCitation(BaseModel):
    """Verified source citation derived strictly from retrieved database chunks."""

    chunk_id: str
    source_id: str
    title: str
    section_title: str | None = None
    chapter_label: str | None = None
    attribution: str
    license: str
    spoiler_level: str
    similarity: float


class CompanionChatResponse(BaseModel):
    """Buffered response payload (used in strict validation mode or non-streaming)."""

    content: str
    model: str
    spoiler_mode: Literal["strict", "standard"]
    buffered: bool
    spoiler_check_flagged: bool = False
    grounding_status: Literal["grounded", "no_match", "unsupported_game", "unavailable"] = "unavailable"
    grounding_note: str | None = None
    citations: list[CompanionCitation] = Field(default_factory=list)
    usage: CompanionUsage = Field(default_factory=CompanionUsage)


class CompanionStatusResponse(BaseModel):
    """Non-secret companion capabilities and budget status."""

    enabled: bool
    model: str
    fallback_model: str | None = None
    default_spoiler_mode: Literal["strict", "standard"] = "strict"
    eval_budget_usd: float
    spent_usd: float
    remaining_budget_usd: float
    budget_note: str
