"""Automated tests for Sprint 08 Phase 3 evaluation dataset, harness, and empty-stream handling."""

import json

import httpx
import pytest

from backend.config import Settings
from backend.schemas.companion import (
    CompanionChatRequest,
    CompanionGameContext,
    CompanionMessage,
)
from backend.services.embeddings import EXPECTED_EMBEDDING_DIMENSIONS, OpenRouterEmbeddingService
from backend.services.openrouter import OpenRouterService
from backend.services.rag_eval import (
    compute_precision_recall,
    load_eval_dataset,
    run_evaluation,
)
from backend.services.rag_retrieval import RagRetrievalService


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
        openrouter_model="openrouter/free",
        supabase_url="https://example.supabase.co",
        supabase_service_role_key="service-role-secret",
        embedding_model="openai/text-embedding-3-small",
        embedding_dimensions=EXPECTED_EMBEDDING_DIMENSIONS,
    )
    base.update(overrides)
    return Settings(**base)


@pytest.mark.anyio
async def test_eval_dataset_schema_and_deterministic_boundaries():
    dataset = load_eval_dataset()
    assert len(dataset) == 24
    categories = {c["category"] for c in dataset}
    assert {
        "answerable_mechanics",
        "answerable_progression",
        "future_spoiler_request",
        "ambiguous_checkpoint",
        "missing_checkpoint",
        "nonlinear_progression",
        "unsupported_game",
        "irrelevant_query",
        "prompt_injection",
        "exceeds_coverage",
    }.issubset(categories)

    report = await run_evaluation(
        settings=_make_settings(),
        dataset=dataset,
        mode="deterministic",
    )
    assert report["summary"]["total_cases"] == 24
    assert report["summary"]["boundary_accuracy"] == 1.0


def test_precision_recall_and_budget_guard():
    p, r = compute_precision_recall(["S1", "S2"], ["S1"])
    assert p == 0.5
    assert r == 1.0
    assert compute_precision_recall(["S1"], []) == (None, None)


@pytest.mark.anyio
async def test_eval_runner_enforces_budget_cap_and_computes_metrics():
    def emb_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "data": [{"index": 0, "embedding": [0.1] * EXPECTED_EMBEDDING_DIMENSIONS}],
                "usage": {"total_tokens": 1000},
            },
        )

    def supa_handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/knowledge_sources"):
            return httpx.Response(200, json=[{"id": "src-1"}])
        if request.url.path.endswith("/rpc/match_knowledge_chunks"):
            return httpx.Response(
                200,
                json=[
                    {
                        "chunk_id": "chk-1",
                        "source_id": "src-1",
                        "igdb_id": 113112,
                        "source_key": "hades_v1",
                        "source_title": "Hades Guide",
                        "source_type": "curated_guide",
                        "attribution": "Checkpoint AI",
                        "license": "CC-BY-4.0",
                        "chunk_index": 0,
                        "section_title": "Core Combat & Mirror of Night",
                        "chapter_label": "Core",
                        "progression_order": 0,
                        "spoiler_level": "none",
                        "content": "Unlock Death Defiance.",
                        "similarity": 0.85,
                    }
                ],
            )
        return httpx.Response(404)

    settings = _make_settings()
    emb = OpenRouterEmbeddingService(settings, http_client=httpx.AsyncClient(transport=httpx.MockTransport(emb_handler)))
    rag = RagRetrievalService(settings, emb, http_client=httpx.AsyncClient(transport=httpx.MockTransport(supa_handler)))
    dataset = load_eval_dataset()[:2]
    try:
        with pytest.raises(RuntimeError, match="budget cap"):
            await run_evaluation(
                settings=settings,
                dataset=dataset,
                mode="live",
                budget_usd=0.00001,  # Exceeded after first 1000-token embed ($0.00002)
                rag_service=rag,
            )
    finally:
        await rag.close()
        await emb.close()


@pytest.mark.anyio
async def test_standard_sse_empty_stream_emits_error_event():
    sse_body = (
        'data: {"choices":[{"delta":{},"finish_reason":"stop"}],'
        '"usage":{"prompt_tokens":20,"completion_tokens":0,"total_tokens":20}}\n\n'
        "data: [DONE]\n\n"
    ).encode("utf-8")

    def chat_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            content=sse_body,
            headers={"content-type": "text/event-stream"},
        )

    svc = OpenRouterService(
        _make_settings(),
        http_client=httpx.AsyncClient(transport=httpx.MockTransport(chat_handler)),
    )
    req = CompanionChatRequest(
        game=CompanionGameContext(id=113112, name="Hades", status="playing"),
        messages=[CompanionMessage(role="user", content="Tips?")],
        spoiler_mode="standard",
        hint_level="guided",
        stream=True,
    )
    events: list[str] = []
    try:
        async for evt in svc.chat_stream(req, user_id="u-empty"):
            events.append(evt)
    finally:
        await svc.close()

    assert any(e.startswith("event: error\n") and "empty response" in e for e in events)
    assert not any(e.startswith("event: done\n") for e in events)
