"""Deterministic spoiler-boundary progression mapper and pgvector semantic retrieval service."""

from dataclasses import dataclass
import re
from typing import Any, Literal

import httpx

from backend.config import Settings
from backend.schemas.companion import CompanionCheckpointEntry, CompanionCitation
from backend.services.embeddings import (
    EXPECTED_EMBEDDING_DIMENSIONS,
    EmbeddingError,
    OpenRouterEmbeddingService,
)

GroundingStatus = Literal["grounded", "no_match", "unsupported_game", "unavailable"]

_CHAPTER_NUM_RE = re.compile(r"\bchapter\s*(\d{1,2})\b", re.I)


@dataclass(frozen=True)
class ProgressionBoundary:
    """Backend-enforced progression cap and allowed spoiler levels."""

    max_progression_order: int
    allowed_spoiler_levels: list[str]
    is_ambiguous: bool
    reason: str


@dataclass(frozen=True)
class RetrievedChunk:
    """Validated knowledge chunk returned by PostgreSQL vector search."""

    chunk_id: str
    source_id: str
    igdb_id: int
    source_key: str
    source_title: str
    source_type: str
    attribution: str
    license: str
    chunk_index: int
    section_title: str | None
    chapter_label: str | None
    progression_order: int
    spoiler_level: str
    content: str
    similarity: float


@dataclass(frozen=True)
class RetrievalResult:
    """Structured outcome of a spoiler-aware semantic retrieval attempt."""

    status: GroundingStatus
    boundary: ProgressionBoundary
    chunks: list[RetrievedChunk]
    citations: list[CompanionCitation]
    embedding_tokens: int = 0
    embedding_cost_usd: float = 0.0
    note: str | None = None


def resolve_progression_boundary(
    igdb_id: int,
    checkpoint: CompanionCheckpointEntry | None,
    game_status: str = "playing",
    spoiler_mode: str = "strict",
) -> ProgressionBoundary:
    """
    Deterministically map player checkpoint metadata to verified knowledge progression limits.
    Unknown or ambiguous progress always restricts retrieval to explicitly spoiler-free ('none') chunks.
    """
    if game_status == "completed" and spoiler_mode == "standard":
        return ProgressionBoundary(
            max_progression_order=1000,
            allowed_spoiler_levels=["none", "early", "mid", "late", "endgame"],
            is_ambiguous=False,
            reason="Completed game in standard mode allows full reference range.",
        )

    if checkpoint is None:
        return ProgressionBoundary(
            max_progression_order=0,
            allowed_spoiler_levels=["none"],
            is_ambiguous=True,
            reason="No checkpoint recorded; restricted to spoiler-free core mechanics.",
        )

    combined = " ".join(
        part.strip()
        for part in (checkpoint.chapter or "", checkpoint.mission or "", checkpoint.location or "")
        if part and part.strip()
    ).lower()

    if not combined:
        return ProgressionBoundary(
            max_progression_order=0,
            allowed_spoiler_levels=["none"],
            is_ambiguous=True,
            reason="Checkpoint lacks chapter, mission, or location; restricted to spoiler-free mechanics.",
        )

    # Nonlinear roguelike: Hades (113112)
    if igdb_id == 113112:
        if any(k in combined for k in ("asphodel", "bone hydra", "lernie", "biome 2")):
            return ProgressionBoundary(20, ["none", "early"], False, "Mapped checkpoint to Asphodel (<= 20).")
        if any(k in combined for k in ("tartarus", "megaera", "meg", "fury", "biome 1")):
            return ProgressionBoundary(10, ["none", "early"], False, "Mapped checkpoint to Tartarus (<= 10).")
        if any(k in combined for k in ("house of hades", "mirror", "skelly", "courtyard", "core")):
            return ProgressionBoundary(0, ["none"], False, "Mapped checkpoint to House of Hades (0).")
        return ProgressionBoundary(0, ["none"], True, "Ambiguous Hades progress; restricted to spoiler-free mechanics.")

    # Nonlinear open-world: Elden Ring (119133)
    if igdb_id == 119133:
        if any(k in combined for k in ("liurnia", "raya lucaria", "academy", "smarag", "rennala")):
            return ProgressionBoundary(20, ["none", "early", "mid"], False, "Mapped checkpoint to Liurnia (<= 20).")
        if any(k in combined for k in ("limgrave", "stormveil", "margit", "weeping peninsula", "castle morne")):
            return ProgressionBoundary(10, ["none", "early"], False, "Mapped checkpoint to Limgrave/Stormveil (<= 10).")
        if any(k in combined for k in ("church of elleh", "gatefront", "first step", "stranded graveyard", "core")):
            return ProgressionBoundary(0, ["none"], False, "Mapped checkpoint to starting area (0).")
        return ProgressionBoundary(0, ["none"], True, "Ambiguous Elden Ring region; restricted to spoiler-free mechanics.")

    # Linear chapter-based: Uncharted 4 (7331)
    if igdb_id == 7331:
        ch_match = _CHAPTER_NUM_RE.search(combined)
        if ch_match:
            ch = int(ch_match.group(1))
            if ch >= 6:
                return ProgressionBoundary(20, ["none", "early"], False, f"Mapped Chapter {ch} to <= 20.")
            if ch >= 1:
                return ProgressionBoundary(10, ["none", "early"], False, f"Mapped Chapter {ch} to <= 10.")
        if any(k in combined for k in ("scotland", "dismas", "madagascar", "tower")):
            return ProgressionBoundary(20, ["none", "early"], False, "Mapped checkpoint to Scotland/Madagascar (<= 20).")
        if any(k in combined for k in ("salvage", "rossi", "auction", "italy", "orphanage")):
            return ProgressionBoundary(10, ["none", "early"], False, "Mapped checkpoint to early chapters (<= 10).")
        return ProgressionBoundary(0, ["none"], True, "Ambiguous Uncharted 4 progress; restricted to spoiler-free mechanics.")

    return ProgressionBoundary(0, ["none"], True, "Unmapped game progression; restricted to spoiler-free mechanics.")


def _format_pgvector(vector: list[float]) -> str:
    return "[" + ",".join(f"{v:.8f}" for v in vector) + "]"


class RagRetrievalService:
    """Service-role pgvector retrieval service with progression filtering and verified citations."""

    def __init__(
        self,
        settings: Settings,
        embedding_service: OpenRouterEmbeddingService,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self._settings = settings
        self._embeddings = embedding_service
        self._owns_client = http_client is None
        self._http = http_client or httpx.AsyncClient(
            timeout=httpx.Timeout(settings.rag_timeout_seconds)
        )

    async def close(self) -> None:
        if self._owns_client:
            await self._http.aclose()

    def _service_headers(self) -> dict[str, str]:
        return {
            "apikey": self._settings.supabase_service_role_key,
            "Authorization": f"Bearer {self._settings.supabase_service_role_key}",
            "Content-Type": "application/json",
        }

    async def _has_knowledge_sources(self, igdb_id: int) -> bool:
        res = await self._http.get(
            f"{self._settings.supabase_url}/rest/v1/knowledge_sources",
            params={"igdb_id": f"eq.{igdb_id}", "select": "id", "limit": "1"},
            headers=self._service_headers(),
        )
        if res.status_code >= 400:
            raise RuntimeError(f"knowledge_sources check failed (HTTP {res.status_code})")
        rows = res.json()
        return isinstance(rows, list) and len(rows) > 0

    async def retrieve_for_query(
        self,
        *,
        igdb_id: int,
        query: str,
        checkpoint: CompanionCheckpointEntry | None,
        game_status: str = "playing",
        spoiler_mode: str = "strict",
    ) -> RetrievalResult:
        """Retrieve spoiler-bounded knowledge chunks and build verified citations."""
        boundary = resolve_progression_boundary(
            igdb_id=igdb_id,
            checkpoint=checkpoint,
            game_status=game_status,
            spoiler_mode=spoiler_mode,
        )

        if (
            not self._settings.supabase_url
            or not self._settings.supabase_service_role_key
            or not self._settings.openrouter_api_key
            or self._settings.embedding_dimensions != EXPECTED_EMBEDDING_DIMENSIONS
        ):
            return RetrievalResult(
                status="unavailable",
                boundary=boundary,
                chunks=[],
                citations=[],
                note="Verified knowledge retrieval is not configured in this environment.",
            )

        cleaned_query = (query or "").strip()
        if not cleaned_query:
            return RetrievalResult(
                status="no_match",
                boundary=boundary,
                chunks=[],
                citations=[],
                note="No query text provided for knowledge retrieval.",
            )

        try:
            has_sources = await self._has_knowledge_sources(igdb_id)
            if not has_sources:
                return RetrievalResult(
                    status="unsupported_game",
                    boundary=boundary,
                    chunks=[],
                    citations=[],
                    note="No curated knowledge sources are indexed for this game yet.",
                )

            emb_result = await self._embeddings.embed_texts([cleaned_query])
            query_vec = _format_pgvector(emb_result.embeddings[0])

            rpc_res = await self._http.post(
                f"{self._settings.supabase_url}/rest/v1/rpc/match_knowledge_chunks",
                headers=self._service_headers(),
                json={
                    "p_igdb_id": igdb_id,
                    "p_query_embedding": query_vec,
                    "p_embedding_model": self._settings.embedding_model,
                    "p_max_progression_order": boundary.max_progression_order,
                    "p_allowed_spoiler_levels": boundary.allowed_spoiler_levels,
                    "p_match_threshold": self._settings.rag_similarity_threshold,
                    "p_match_count": self._settings.rag_top_k,
                },
            )
            if rpc_res.status_code >= 400:
                return RetrievalResult(
                    status="unavailable",
                    boundary=boundary,
                    chunks=[],
                    citations=[],
                    embedding_tokens=emb_result.total_tokens,
                    embedding_cost_usd=emb_result.estimated_cost_usd,
                    note="Verified knowledge retrieval failed temporarily.",
                )

            raw_rows = rpc_res.json()
            if not isinstance(raw_rows, list) or not raw_rows:
                return RetrievalResult(
                    status="no_match",
                    boundary=boundary,
                    chunks=[],
                    citations=[],
                    embedding_tokens=emb_result.total_tokens,
                    embedding_cost_usd=emb_result.estimated_cost_usd,
                    note="No curated reference chunks matched within your current spoiler boundary.",
                )

            chunks: list[RetrievedChunk] = []
            citations: list[CompanionCitation] = []
            for row in raw_rows:
                if not isinstance(row, dict) or int(row.get("igdb_id", -1)) != igdb_id:
                    continue
                if int(row.get("progression_order", 999999)) > boundary.max_progression_order:
                    continue
                if str(row.get("spoiler_level", "")) not in boundary.allowed_spoiler_levels:
                    continue
                chunk = RetrievedChunk(
                    chunk_id=str(row["chunk_id"]),
                    source_id=str(row["source_id"]),
                    igdb_id=int(row["igdb_id"]),
                    source_key=str(row["source_key"]),
                    source_title=str(row["source_title"]),
                    source_type=str(row["source_type"]),
                    attribution=str(row["attribution"]),
                    license=str(row["license"]),
                    chunk_index=int(row["chunk_index"]),
                    section_title=row.get("section_title"),
                    chapter_label=row.get("chapter_label"),
                    progression_order=int(row["progression_order"]),
                    spoiler_level=str(row["spoiler_level"]),
                    content=str(row["content"]),
                    similarity=round(float(row["similarity"]), 4),
                )
                chunks.append(chunk)
                citations.append(
                    CompanionCitation(
                        chunk_id=chunk.chunk_id,
                        source_id=chunk.source_id,
                        title=chunk.source_title,
                        section_title=chunk.section_title,
                        chapter_label=chunk.chapter_label,
                        attribution=chunk.attribution,
                        license=chunk.license,
                        spoiler_level=chunk.spoiler_level,
                        similarity=chunk.similarity,
                    )
                )

            if not chunks:
                return RetrievalResult(
                    status="no_match",
                    boundary=boundary,
                    chunks=[],
                    citations=[],
                    embedding_tokens=emb_result.total_tokens,
                    embedding_cost_usd=emb_result.estimated_cost_usd,
                    note="No curated reference chunks passed spoiler-boundary verification.",
                )

            return RetrievalResult(
                status="grounded",
                boundary=boundary,
                chunks=chunks,
                citations=citations,
                embedding_tokens=emb_result.total_tokens,
                embedding_cost_usd=emb_result.estimated_cost_usd,
                note=f"Grounded in {len(chunks)} verified reference section(s).",
            )
        except (EmbeddingError, httpx.HTTPError, RuntimeError, ValueError, KeyError):
            return RetrievalResult(
                status="unavailable",
                boundary=boundary,
                chunks=[],
                citations=[],
                note="Verified knowledge retrieval is temporarily unavailable.",
            )
