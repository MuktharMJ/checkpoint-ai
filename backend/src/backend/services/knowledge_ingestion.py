"""Trusted backend-only idempotent RAG knowledge chunking, deduplication, and pgvector ingestion."""

import asyncio
from dataclasses import dataclass
import hashlib
import json
import math
from pathlib import Path
import re
from typing import Any

import httpx

from backend.config import Settings, get_settings
from backend.services.embeddings import EXPECTED_EMBEDDING_DIMENSIONS, OpenRouterEmbeddingService
from backend.services.igdb import IGDBService
from backend.services.supabase_catalog import SupabaseCatalogService

VALID_SPOILER_LEVELS = {"none", "early", "mid", "late", "endgame"}
DEFAULT_CORPUS_PATH = Path(__file__).resolve().parents[3] / "data" / "curated_knowledge.json"


class IngestionError(Exception):
    """Structured error raised during knowledge ingestion."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


@dataclass(frozen=True)
class PreparedChunk:
    """Normalized chunk ready for deduplication, embedding, and persistence."""

    chunk_index: int
    section_title: str | None
    chapter_label: str | None
    progression_order: int
    spoiler_level: str
    content: str
    token_count: int
    content_hash: str
    metadata: dict[str, Any]


@dataclass(frozen=True)
class IngestionReport:
    """Summary of an idempotent ingestion run."""

    sources_processed: int
    chunks_total: int
    chunks_embedded: int
    chunks_skipped: int
    chunks_deleted: int
    total_tokens: int
    estimated_cost_usd: float


def compute_content_hash(text: str) -> str:
    """Compute deterministic SHA-256 hex digest over whitespace-normalized text."""
    normalized = re.sub(r"\s+", " ", text.strip())
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def estimate_token_count(text: str) -> int:
    """Conservative token count approximation (~4 characters per token)."""
    cleaned = text.strip()
    if not cleaned:
        return 0
    return max(1, math.ceil(len(cleaned) / 4))


def chunk_document(text: str, max_chars: int = 900, overlap_chars: int = 120) -> list[str]:
    """Deterministically split text into bounded chunks along sentence/word boundaries."""
    cleaned = re.sub(r"\s+", " ", (text or "").strip())
    if not cleaned:
        return []
    if len(cleaned) <= max_chars:
        return [cleaned]

    chunks: list[str] = []
    start = 0
    length = len(cleaned)
    safe_overlap = max(0, min(overlap_chars, max_chars // 3))

    while start < length:
        end = min(length, start + max_chars)
        if end < length:
            # Prefer breaking on sentence boundary, then space
            sentence_break = max(
                cleaned.rfind(". ", start + max_chars // 2, end),
                cleaned.rfind("! ", start + max_chars // 2, end),
                cleaned.rfind("? ", start + max_chars // 2, end),
            )
            if sentence_break != -1:
                end = sentence_break + 1
            else:
                space_break = cleaned.rfind(" ", start + max_chars // 2, end)
                if space_break != -1:
                    end = space_break

        piece = cleaned[start:end].strip()
        if piece:
            chunks.append(piece)

        if end >= length:
            break
        next_start = max(start + 1, end - safe_overlap)
        start = next_start

    return chunks


def build_source_chunks(source_doc: dict[str, Any], max_chars: int = 900, overlap_chars: int = 120) -> list[PreparedChunk]:
    """Validate and expand a curated source document into ordered PreparedChunk items."""
    sections = source_doc.get("sections")
    if not isinstance(sections, list) or not sections:
        raise IngestionError(400, f"Source '{source_doc.get('source_key')}' has no sections.")

    prepared: list[PreparedChunk] = []
    chunk_index = 0
    for section in sections:
        if not isinstance(section, dict):
            continue
        spoiler = str(section.get("spoiler_level", "none")).strip().lower()
        if spoiler not in VALID_SPOILER_LEVELS:
            raise IngestionError(400, f"Invalid spoiler_level '{spoiler}'.")
        progression_order = int(section.get("progression_order", 0))
        if progression_order < 0:
            raise IngestionError(400, "progression_order must be >= 0.")

        section_title = section.get("section_title")
        chapter_label = section.get("chapter_label")
        pieces = chunk_document(str(section.get("content", "")), max_chars=max_chars, overlap_chars=overlap_chars)
        for piece in pieces:
            prepared.append(
                PreparedChunk(
                    chunk_index=chunk_index,
                    section_title=str(section_title).strip() if section_title else None,
                    chapter_label=str(chapter_label).strip() if chapter_label else None,
                    progression_order=progression_order,
                    spoiler_level=spoiler,
                    content=piece,
                    token_count=estimate_token_count(piece),
                    content_hash=compute_content_hash(piece),
                    metadata={
                        "game_name": source_doc.get("game_name"),
                        "source_key": source_doc.get("source_key"),
                    },
                )
            )
            chunk_index += 1

    if not prepared:
        raise IngestionError(400, f"Source '{source_doc.get('source_key')}' produced zero chunks.")
    return prepared


def load_curated_corpus(path: Path = DEFAULT_CORPUS_PATH) -> list[dict[str, Any]]:
    """Load and validate the curated JSON knowledge corpus."""
    raw = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(raw, list) or not raw:
        raise IngestionError(400, "Curated corpus must be a non-empty JSON list.")
    for item in raw:
        if not isinstance(item, dict):
            raise IngestionError(400, "Each corpus entry must be an object.")
        if not isinstance(item.get("igdb_id"), int) or item["igdb_id"] < 1:
            raise IngestionError(400, f"Invalid igdb_id in corpus entry: {item.get('source_key')}")
        for required_key in ("source_key", "title", "attribution", "license"):
            if not isinstance(item.get(required_key), str) or not item[required_key].strip():
                raise IngestionError(400, f"Missing required metadata '{required_key}'.")
    return raw


def _format_pgvector(vector: list[float]) -> str:
    return "[" + ",".join(f"{v:.8f}" for v in vector) + "]"


class KnowledgeIngestionService:
    """Service-role Supabase knowledge ingestion pipeline with idempotent deduplication."""

    def __init__(
        self,
        settings: Settings,
        embedding_service: OpenRouterEmbeddingService,
        igdb_service: IGDBService | None = None,
        catalog_service: SupabaseCatalogService | None = None,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self._settings = settings
        self._embeddings = embedding_service
        self._igdb = igdb_service
        self._catalog = catalog_service
        self._owns_client = http_client is None
        self._http = http_client or httpx.AsyncClient(timeout=httpx.Timeout(15.0))

    async def close(self) -> None:
        if self._owns_client:
            await self._http.aclose()

    def _service_headers(self, prefer: str | None = None) -> dict[str, str]:
        headers = {
            "apikey": self._settings.supabase_service_role_key,
            "Authorization": f"Bearer {self._settings.supabase_service_role_key}",
            "Content-Type": "application/json",
        }
        if prefer:
            headers["Prefer"] = prefer
        return headers

    async def _ensure_game_exists(self, igdb_id: int) -> None:
        endpoint = f"{self._settings.supabase_url}/rest/v1/games"
        res = await self._http.get(
            endpoint,
            params={"igdb_id": f"eq.{igdb_id}", "select": "igdb_id"},
            headers=self._service_headers(),
        )
        if res.status_code >= 400:
            raise IngestionError(502, f"Unable to check public.games for igdb_id={igdb_id}.")
        if res.json():
            return
        if self._igdb and self._catalog:
            game = await self._igdb.get_game_detail(igdb_id)
            await self._catalog.upsert_game("system-rag-ingestion", game)
            return
        raise IngestionError(404, f"Game igdb_id={igdb_id} is missing from public.games.")

    async def _fetch_existing_source_and_chunks(
        self, igdb_id: int, source_key: str
    ) -> tuple[str | None, dict[int, dict[str, Any]]]:
        src_res = await self._http.get(
            f"{self._settings.supabase_url}/rest/v1/knowledge_sources",
            params={"igdb_id": f"eq.{igdb_id}", "source_key": f"eq.{source_key}", "select": "id"},
            headers=self._service_headers(),
        )
        if src_res.status_code >= 400:
            raise IngestionError(502, f"Failed to read knowledge_source (HTTP {src_res.status_code}).")
        src_rows = src_res.json()
        if not isinstance(src_rows, list) or not src_rows:
            return None, {}
        source_id = str(src_rows[0]["id"])
        chunk_res = await self._http.get(
            f"{self._settings.supabase_url}/rest/v1/knowledge_chunks",
            params={
                "source_id": f"eq.{source_id}",
                "select": "chunk_index,content_hash,embedding_model,embedding_dimensions",
            },
            headers=self._service_headers(),
        )
        if chunk_res.status_code >= 400:
            raise IngestionError(502, f"Failed to read existing chunks (HTTP {chunk_res.status_code}).")
        existing: dict[int, dict[str, Any]] = {}
        for row in chunk_res.json():
            if isinstance(row, dict) and isinstance(row.get("chunk_index"), int):
                existing[row["chunk_index"]] = row
        return source_id, existing

    async def ingest_corpus(self, corpus: list[dict[str, Any]]) -> IngestionReport:
        """Idempotently chunk, deduplicate, embed, and atomically persist source documents."""
        if not self._settings.supabase_url or not self._settings.supabase_service_role_key:
            raise IngestionError(503, "Supabase service-role configuration is required for ingestion.")
        if self._settings.embedding_dimensions != EXPECTED_EMBEDDING_DIMENSIONS:
            raise IngestionError(
                500,
                f"EMBEDDING_DIMENSIONS must be {EXPECTED_EMBEDDING_DIMENSIONS} to match vector(1536).",
            )

        sources_processed = 0
        chunks_total = 0
        chunks_embedded = 0
        chunks_skipped = 0
        chunks_deleted = 0
        total_tokens = 0
        estimated_cost_usd = 0.0

        for source_doc in corpus:
            igdb_id = int(source_doc["igdb_id"])
            await self._ensure_game_exists(igdb_id)

            prepared = build_source_chunks(source_doc)
            source_hash = compute_content_hash("\n".join(c.content_hash for c in prepared))
            existing_source_id, existing_by_idx = await self._fetch_existing_source_and_chunks(
                igdb_id, str(source_doc["source_key"])
            )

            to_embed: list[PreparedChunk] = []
            for chunk in prepared:
                prev = existing_by_idx.get(chunk.chunk_index)
                if (
                    prev
                    and prev.get("content_hash") == chunk.content_hash
                    and prev.get("embedding_model") == self._settings.embedding_model
                    and prev.get("embedding_dimensions") == self._settings.embedding_dimensions
                ):
                    chunks_skipped += 1
                else:
                    to_embed.append(chunk)

            chunk_rows: list[dict[str, Any]] = []
            if to_embed:
                # Generate all embeddings before any DB mutation so failed embeds leave DB untouched
                unique_texts: dict[str, str] = {}
                for chunk in to_embed:
                    unique_texts.setdefault(chunk.content_hash, chunk.content)

                ordered_hashes = list(unique_texts.keys())
                batch_result = await self._embeddings.embed_texts(
                    [unique_texts[h] for h in ordered_hashes]
                )
                vector_by_hash = dict(zip(ordered_hashes, batch_result.embeddings, strict=True))
                total_tokens += batch_result.total_tokens
                estimated_cost_usd = round(estimated_cost_usd + batch_result.estimated_cost_usd, 8)
                chunks_embedded += len(to_embed)

                chunk_rows = [
                    {
                        "chunk_index": chunk.chunk_index,
                        "section_title": chunk.section_title,
                        "chapter_label": chunk.chapter_label,
                        "progression_order": chunk.progression_order,
                        "spoiler_level": chunk.spoiler_level,
                        "content": chunk.content,
                        "token_count": chunk.token_count,
                        "content_hash": chunk.content_hash,
                        "embedding": _format_pgvector(vector_by_hash[chunk.content_hash]),
                        "embedding_model": batch_result.model,
                        "embedding_dimensions": batch_result.dimensions,
                        "metadata": chunk.metadata,
                    }
                    for chunk in to_embed
                ]

            max_index = prepared[-1].chunk_index
            has_stale = any(idx > max_index for idx in existing_by_idx)
            if existing_source_id is None or chunk_rows or has_stale:
                rpc_res = await self._http.post(
                    f"{self._settings.supabase_url}/rest/v1/rpc/replace_knowledge_source_chunks",
                    headers=self._service_headers(),
                    json={
                        "p_igdb_id": igdb_id,
                        "p_source_key": source_doc["source_key"],
                        "p_title": source_doc["title"],
                        "p_source_type": source_doc.get("source_type", "curated_guide"),
                        "p_source_url": source_doc.get("source_url"),
                        "p_attribution": source_doc["attribution"],
                        "p_license": source_doc["license"],
                        "p_content_hash": source_hash,
                        "p_chunks": chunk_rows,
                        "p_max_chunk_index": max_index,
                    },
                )
                if rpc_res.status_code >= 400:
                    raise IngestionError(
                        502,
                        f"Atomic knowledge ingestion RPC failed (HTTP {rpc_res.status_code}).",
                    )
                rpc_data = rpc_res.json()
                if isinstance(rpc_data, list) and rpc_data and isinstance(rpc_data[0], dict):
                    chunks_deleted += int(rpc_data[0].get("deleted_count", 0))

            sources_processed += 1
            chunks_total += len(prepared)

        return IngestionReport(
            sources_processed=sources_processed,
            chunks_total=chunks_total,
            chunks_embedded=chunks_embedded,
            chunks_skipped=chunks_skipped,
            chunks_deleted=chunks_deleted,
            total_tokens=total_tokens,
            estimated_cost_usd=estimated_cost_usd,
        )


async def run_default_ingestion() -> IngestionReport:
    """CLI entrypoint to ingest `backend/data/curated_knowledge.json` using service_role."""
    settings = get_settings()
    corpus = load_curated_corpus()
    embeddings = OpenRouterEmbeddingService(settings)
    igdb = IGDBService(settings)
    catalog = SupabaseCatalogService(settings)
    ingestion = KnowledgeIngestionService(settings, embeddings, igdb_service=igdb, catalog_service=catalog)
    try:
        return await ingestion.ingest_corpus(corpus)
    finally:
        await ingestion.close()
        await catalog.close()
        await igdb.close()
        await embeddings.close()


if __name__ == "__main__":
    report = asyncio.run(run_default_ingestion())
    print(json.dumps(report.__dict__, indent=2))
