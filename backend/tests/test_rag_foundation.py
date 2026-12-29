"""Automated tests for Sprint 08 Phase 1 RAG foundation (embeddings, ingestion, corpus, SQL)."""

import json
from pathlib import Path

import httpx
import pytest

from backend.config import Settings
from backend.services.embeddings import (
    EXPECTED_EMBEDDING_DIMENSIONS,
    EmbeddingError,
    OpenRouterEmbeddingService,
    estimate_embedding_cost_usd,
)
from backend.services.knowledge_ingestion import (
    KnowledgeIngestionService,
    build_source_chunks,
    chunk_document,
    compute_content_hash,
    load_curated_corpus,
)


def _make_settings(**overrides) -> Settings:
    base = dict(
        app_name="Test API",
        app_env="test",
        cors_origins=["http://localhost:5173"],
        twitch_client_id="cid",
        twitch_client_secret="csecret",
        igdb_search_cache_ttl_seconds=60,
        igdb_detail_cache_ttl_seconds=60,
        igdb_timeout_seconds=5.0,
        openrouter_api_key="or-test-key",
        supabase_url="https://example.supabase.co",
        supabase_service_role_key="service-role-secret",
        embedding_model="openai/text-embedding-3-small",
        embedding_dimensions=EXPECTED_EMBEDDING_DIMENSIONS,
        embedding_batch_size=2,
        embedding_max_retries=2,
    )
    base.update(overrides)
    return Settings(**base)


def _vec(seed: float = 0.25) -> list[float]:
    return [seed] * EXPECTED_EMBEDDING_DIMENSIONS


@pytest.mark.anyio
async def test_embedding_service_batches_retries_and_validates():
    calls: list[list[str]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        calls.append(body["input"])
        if len(calls) == 1:
            return httpx.Response(429, json={"error": "rate limit"})
        return httpx.Response(
            200,
            json={
                "data": [
                    {"index": idx, "embedding": _vec(0.1 * (idx + 1))}
                    for idx in range(len(body["input"]))
                ],
                "usage": {"total_tokens": 12},
            },
        )

    service = OpenRouterEmbeddingService(
        _make_settings(),
        http_client=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
    )
    try:
        result = await service.embed_texts(["chunk one", "chunk two", "chunk three"])
    finally:
        await service.close()

    assert len(calls) == 3  # batch 1 failed once + retried, batch 2 succeeded
    assert len(result.embeddings) == 3
    assert result.dimensions == EXPECTED_EMBEDDING_DIMENSIONS
    assert result.total_tokens == 24
    assert result.estimated_cost_usd == estimate_embedding_cost_usd("openai/text-embedding-3-small", 24)


@pytest.mark.anyio
async def test_embedding_service_rejects_invalid_vectors_dimensions_and_missing_key():
    with pytest.raises(EmbeddingError) as dim_cfg_exc:
        OpenRouterEmbeddingService(_make_settings(embedding_dimensions=768))
    assert dim_cfg_exc.value.status_code == 500

    no_key = OpenRouterEmbeddingService(_make_settings(openrouter_api_key=""))
    with pytest.raises(EmbeddingError) as exc_info:
        await no_key.embed_texts(["hello"])
    assert exc_info.value.status_code == 503
    await no_key.close()

    def bad_dim_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"data": [{"index": 0, "embedding": [0.1, 0.2]}]},
        )

    bad_dim = OpenRouterEmbeddingService(
        _make_settings(embedding_max_retries=0),
        http_client=httpx.AsyncClient(transport=httpx.MockTransport(bad_dim_handler)),
    )
    with pytest.raises(EmbeddingError) as dim_exc:
        await bad_dim.embed_texts(["hello"])
    assert dim_exc.value.status_code == 502
    await bad_dim.close()

    def bad_type_handler(_request: httpx.Request) -> httpx.Response:
        arr = [0.1] * (EXPECTED_EMBEDDING_DIMENSIONS - 1) + ["bad"]
        return httpx.Response(
            200,
            content=json.dumps({"data": [{"index": 0, "embedding": arr}]}).encode("utf-8"),
            headers={"content-type": "application/json"},
        )

    bad_type = OpenRouterEmbeddingService(
        _make_settings(embedding_max_retries=0),
        http_client=httpx.AsyncClient(transport=httpx.MockTransport(bad_type_handler)),
    )
    with pytest.raises(EmbeddingError) as type_exc:
        await bad_type.embed_texts(["hello"])
    assert type_exc.value.status_code == 502
    await bad_type.close()


def test_chunk_document_deterministic_and_hashed():
    text = "First sentence is here. Second sentence follows closely. Third sentence ends the block cleanly."
    chunks = chunk_document(text, max_chars=55, overlap_chars=10)
    assert len(chunks) >= 2
    assert compute_content_hash("  hello   world ") == compute_content_hash("hello world")


@pytest.mark.anyio
async def test_idempotent_atomic_ingestion_deduplicates_skips_and_prunes():
    state = {
        "games": {113112},
        "sources": {},
        "chunks": {},  # (source_id, chunk_index) -> row
        "embed_calls": 0,
    }

    def embed_handler(request: httpx.Request) -> httpx.Response:
        state["embed_calls"] += 1
        body = json.loads(request.content.decode("utf-8"))
        return httpx.Response(
            200,
            json={
                "data": [
                    {"index": idx, "embedding": _vec(0.25)}
                    for idx in range(len(body["input"]))
                ],
                "usage": {"total_tokens": 20},
            },
        )

    def supa_handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path.endswith("/games") and request.method == "GET":
            igdb_id = int(request.url.params["igdb_id"].split(".")[1])
            return httpx.Response(200, json=[{"igdb_id": igdb_id}] if igdb_id in state["games"] else [])
        if path.endswith("/knowledge_sources") and request.method == "GET":
            igdb_id = int(request.url.params["igdb_id"].split(".")[1])
            source_key = request.url.params["source_key"].split(".", 1)[1]
            sid = state["sources"].get((igdb_id, source_key))
            return httpx.Response(200, json=[{"id": sid}] if sid else [])
        if path.endswith("/knowledge_chunks") and request.method == "GET":
            sid = request.url.params["source_id"].split(".")[1]
            rows = [r for (s, _idx), r in state["chunks"].items() if s == sid]
            return httpx.Response(200, json=rows)
        if path.endswith("/rpc/replace_knowledge_source_chunks") and request.method == "POST":
            body = json.loads(request.content.decode("utf-8"))
            key = (body["p_igdb_id"], body["p_source_key"])
            sid = state["sources"].setdefault(key, "src-uuid-1")
            for row in body["p_chunks"]:
                state["chunks"][(sid, row["chunk_index"])] = row
            max_idx = body["p_max_chunk_index"]
            deleted = 0
            for k in [k for k in state["chunks"] if k[0] == sid and k[1] > max_idx]:
                del state["chunks"][k]
                deleted += 1
            return httpx.Response(200, json=[{"source_id": sid, "deleted_count": deleted}])
        return httpx.Response(404)

    doc = {
        "igdb_id": 113112,
        "game_name": "Hades",
        "source_key": "hades_test_v1",
        "title": "Hades Test",
        "attribution": "Test",
        "license": "CC-BY-4.0",
        "sections": [
            {
                "section_title": "S1",
                "chapter_label": "Core",
                "progression_order": 0,
                "spoiler_level": "none",
                "content": "Identical text block.",
            },
            {
                "section_title": "S2",
                "chapter_label": "Core",
                "progression_order": 10,
                "spoiler_level": "early",
                "content": "Identical text block.",
            },
        ],
    }

    settings = _make_settings()
    emb = OpenRouterEmbeddingService(settings, http_client=httpx.AsyncClient(transport=httpx.MockTransport(embed_handler)))
    ing = KnowledgeIngestionService(settings, emb, http_client=httpx.AsyncClient(transport=httpx.MockTransport(supa_handler)))

    try:
        r1 = await ing.ingest_corpus([doc])
        assert r1.chunks_total == 2
        assert r1.chunks_embedded == 2
        assert r1.chunks_skipped == 0
        assert state["embed_calls"] == 1

        # Second run skips both unchanged chunks and makes 0 embedding or RPC calls
        r2 = await ing.ingest_corpus([doc])
        assert r2.chunks_embedded == 0
        assert r2.chunks_skipped == 2
        assert state["embed_calls"] == 1

        # Third run with fewer sections atomically prunes stale trailing chunk
        shrunk = {**doc, "sections": [doc["sections"][0]]}
        r3 = await ing.ingest_corpus([shrunk])
        assert r3.chunks_deleted == 1
        assert len(state["chunks"]) == 1
    finally:
        await ing.close()
        await emb.close()


def test_curated_corpus_and_sql_migration_0003():
    corpus = load_curated_corpus()
    assert len(corpus) == 3
    igdb_ids = {item["igdb_id"] for item in corpus}
    assert igdb_ids == {113112, 119133, 7331}

    total_tokens = 0
    for source in corpus:
        chunks = build_source_chunks(source)
        assert len(chunks) >= 3
        total_tokens += sum(c.token_count for c in chunks)

    assert estimate_embedding_cost_usd("openai/text-embedding-3-small", total_tokens) < 0.001

    sql_path = Path(__file__).resolve().parents[2] / "supabase" / "migrations" / "0003_rag_knowledge_pgvector.sql"
    sql = sql_path.read_text(encoding="utf-8")
    assert "BEGIN;" in sql and "COMMIT;" in sql
    assert "CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;" in sql
    assert "extensions.vector(1536)" in sql
    assert "CHECK (embedding_dimensions = 1536)" in sql
    assert "FOREIGN KEY (source_id, igdb_id)" in sql
    assert "REFERENCES public.knowledge_sources(id, igdb_id)" in sql
    assert "CREATE OR REPLACE FUNCTION public.replace_knowledge_source_chunks" in sql
    assert "ENABLE ROW LEVEL SECURITY;" in sql
    assert "REVOKE ALL ON TABLE public.knowledge_sources FROM PUBLIC, anon, authenticated;" in sql
    assert "REVOKE ALL ON TABLE public.knowledge_chunks FROM PUBLIC, anon, authenticated;" in sql
    assert "GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.knowledge_sources TO service_role;" in sql
    assert "GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.knowledge_chunks TO service_role;" in sql
    assert "TO authenticated" not in sql.split("REVOKE ALL ON TABLE public.knowledge_sources")[1]
    assert "CREATE POLICY" not in sql

    sql4_path = Path(__file__).resolve().parents[2] / "supabase" / "migrations" / "0004_fix_rag_rpc_ambiguity.sql"
    sql4 = sql4_path.read_text(encoding="utf-8")
    assert "BEGIN;" in sql4 and "COMMIT;" in sql4
    assert "ON CONFLICT ON CONSTRAINT knowledge_chunks_source_index_unique" in sql4
    assert "RETURNS TABLE (result_source_id UUID, deleted_count INTEGER)" in sql4
    assert "GRANT EXECUTE ON FUNCTION public.replace_knowledge_source_chunks" in sql4
