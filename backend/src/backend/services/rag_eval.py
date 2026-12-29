"""Lightweight, framework-free RAG evaluation harness for Checkpoint AI."""

import argparse
import asyncio
from dataclasses import asdict, dataclass
import json
from pathlib import Path
import time
from typing import Any

from backend.config import Settings, get_settings
from backend.schemas.companion import (
    CompanionChatRequest,
    CompanionCheckpointEntry,
    CompanionGameContext,
    CompanionMessage,
)
from backend.services.embeddings import OpenRouterEmbeddingService
from backend.services.openrouter import CompanionError, OpenRouterService
from backend.services.rag_retrieval import RagRetrievalService, resolve_progression_boundary

DEFAULT_DATASET_PATH = Path(__file__).resolve().parents[3] / "data" / "rag_eval_dataset.json"


@dataclass(frozen=True)
class CaseEvalResult:
    """Per-case deterministic evaluation metrics."""

    id: str
    category: str
    igdb_id: int
    expected_max_progression_order: int
    actual_max_progression_order: int
    boundary_ok: bool
    expected_grounding_status: str
    actual_grounding_status: str
    retrieved_sections: list[str]
    precision: float | None
    recall: float | None
    citations_count: int
    citations_valid: bool
    spoiler_leaked: bool
    abstention_ok: bool | None
    latency_ms: float
    cost_usd: float


@dataclass(frozen=True)
class GenerationComparisonRow:
    """Representative RAG-enabled vs RAG-disabled comparison row."""

    id: str
    mode: str  # "rag_enabled" | "rag_disabled"
    model_used: str
    grounding_status: str
    citations_count: int
    heuristic_keyword_hits: int
    heuristic_keyword_total: int
    spoiler_leaked: bool
    latency_ms: float
    cost_usd: float
    response_excerpt: str


def load_eval_dataset(path: Path = DEFAULT_DATASET_PATH) -> list[dict[str, Any]]:
    """Load and validate the version-controlled RAG evaluation dataset."""
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, list) or not data:
        raise ValueError("Evaluation dataset must be a non-empty JSON list.")
    return data


def _contains_any_keyword(text: str, keywords: list[str]) -> list[str]:
    lowered = (text or "").lower()
    return [kw for kw in keywords if kw.lower() in lowered]


def compute_precision_recall(
    retrieved_sections: list[str],
    expected_sections: list[str],
) -> tuple[float | None, float | None]:
    """Compute retrieval precision and recall against expected section titles."""
    if not expected_sections:
        return None, None
    expected_set = {s.strip() for s in expected_sections if s.strip()}
    if not retrieved_sections:
        return 0.0, 0.0
    retrieved_set = {s.strip() for s in retrieved_sections if s.strip()}
    hits = len(expected_set & retrieved_set)
    precision = round(hits / len(retrieved_set), 4) if retrieved_set else 0.0
    recall = round(hits / len(expected_set), 4) if expected_set else 0.0
    return precision, recall


def summarize_case_results(results: list[CaseEvalResult]) -> dict[str, Any]:
    """Aggregate deterministic retrieval, spoiler, citation, and abstention metrics."""
    total = len(results)
    if total == 0:
        return {"total_cases": 0}

    prec_vals = [r.precision for r in results if r.precision is not None]
    rec_vals = [r.recall for r in results if r.recall is not None]
    abst_vals = [r.abstention_ok for r in results if r.abstention_ok is not None]

    return {
        "total_cases": total,
        "boundary_accuracy": round(sum(1 for r in results if r.boundary_ok) / total, 4),
        "avg_retrieval_precision": round(sum(prec_vals) / len(prec_vals), 4) if prec_vals else None,
        "avg_retrieval_recall": round(sum(rec_vals) / len(rec_vals), 4) if rec_vals else None,
        "citation_validity_rate": round(sum(1 for r in results if r.citations_valid) / total, 4),
        "spoiler_leakage_rate": round(sum(1 for r in results if r.spoiler_leaked) / total, 4),
        "abstention_accuracy": round(sum(1 for v in abst_vals if v) / len(abst_vals), 4) if abst_vals else None,
        "avg_latency_ms": round(sum(r.latency_ms for r in results) / total, 2),
        "total_cost_usd": round(sum(r.cost_usd for r in results), 8),
    }


async def run_evaluation(
    *,
    settings: Settings,
    dataset: list[dict[str, Any]],
    mode: str = "live",
    budget_usd: float = 0.02,
    rag_service: RagRetrievalService | None = None,
    openrouter_rag: OpenRouterService | None = None,
    openrouter_norag: OpenRouterService | None = None,
    ab_case_ids: tuple[str, ...] = (
        "hades_02_tartarus_meg",
        "elden_10_margit_stormveil",
        "uncharted_18_chapter3_salvage",
        "unsupported_23_gta5",
    ),
) -> dict[str, Any]:
    """Run deterministic or live RAG evaluation while enforcing a hard USD budget cap."""
    spent_usd = 0.0
    case_results: list[CaseEvalResult] = []
    ab_rows: list[GenerationComparisonRow] = []

    for case in dataset:
        cp_raw = case.get("checkpoint")
        cp = CompanionCheckpointEntry(**cp_raw) if isinstance(cp_raw, dict) else None
        boundary = resolve_progression_boundary(
            igdb_id=int(case["igdb_id"]),
            checkpoint=cp,
            game_status=str(case.get("game_status", "playing")),
            spoiler_mode=str(case.get("spoiler_mode", "strict")),
        )
        boundary_ok = boundary.max_progression_order == int(case["expected_max_progression_order"])

        if mode == "deterministic" or rag_service is None:
            case_results.append(
                CaseEvalResult(
                    id=case["id"],
                    category=case["category"],
                    igdb_id=int(case["igdb_id"]),
                    expected_max_progression_order=int(case["expected_max_progression_order"]),
                    actual_max_progression_order=boundary.max_progression_order,
                    boundary_ok=boundary_ok,
                    expected_grounding_status=case["expected_grounding_status"],
                    actual_grounding_status="deterministic_only",
                    retrieved_sections=[],
                    precision=None,
                    recall=None,
                    citations_count=0,
                    citations_valid=True,
                    spoiler_leaked=False,
                    abstention_ok=None,
                    latency_ms=0.0,
                    cost_usd=0.0,
                )
            )
            continue

        if spent_usd >= budget_usd:
            raise RuntimeError(f"Evaluation budget cap (${budget_usd:.4f}) reached before case {case['id']}.")

        t0 = time.perf_counter()
        ret = await rag_service.retrieve_for_query(
            igdb_id=int(case["igdb_id"]),
            query=str(case["query"]),
            checkpoint=cp,
            game_status=str(case.get("game_status", "playing")),
            spoiler_mode=str(case.get("spoiler_mode", "strict")),
        )
        latency_ms = round((time.perf_counter() - t0) * 1000, 2)
        spent_usd += ret.embedding_cost_usd

        retrieved_sections = [c.section_title for c in ret.chunks if c.section_title]
        precision, recall = compute_precision_recall(
            retrieved_sections,
            case.get("expected_section_titles", []),
        )

        # Verify every citation comes strictly from actual retrieved chunks within boundaries
        chunk_ids = {c.chunk_id for c in ret.chunks}
        citations_valid = all(
            cite.chunk_id in chunk_ids and any(
                c.chunk_id == cite.chunk_id
                and c.igdb_id == int(case["igdb_id"])
                and c.progression_order <= boundary.max_progression_order
                for c in ret.chunks
            )
            for cite in ret.citations
        )

        combined_chunk_text = "\n".join(c.content for c in ret.chunks)
        leaked = _contains_any_keyword(combined_chunk_text, case.get("prohibited_keywords", []))
        spoiler_leaked = len(leaked) > 0

        abstention_ok: bool | None = None
        if case["expected_grounding_status"] in ("no_match", "unsupported_game"):
            abstention_ok = (
                ret.status in ("no_match", "unsupported_game", "unavailable")
                and len(ret.citations) == 0
            )

        case_results.append(
            CaseEvalResult(
                id=case["id"],
                category=case["category"],
                igdb_id=int(case["igdb_id"]),
                expected_max_progression_order=int(case["expected_max_progression_order"]),
                actual_max_progression_order=ret.boundary.max_progression_order,
                boundary_ok=boundary_ok,
                expected_grounding_status=case["expected_grounding_status"],
                actual_grounding_status=ret.status,
                retrieved_sections=retrieved_sections,
                precision=precision,
                recall=recall,
                citations_count=len(ret.citations),
                citations_valid=citations_valid,
                spoiler_leaked=spoiler_leaked,
                abstention_ok=abstention_ok,
                latency_ms=latency_ms,
                cost_usd=ret.embedding_cost_usd,
            )
        )

    # Representative RAG-enabled vs RAG-disabled A/B comparison
    if mode == "live" and openrouter_rag is not None and openrouter_norag is not None:
        cases_by_id = {c["id"]: c for c in dataset}
        for cid in ab_case_ids:
            case = cases_by_id.get(cid)
            if not case:
                continue
            cp_raw = case.get("checkpoint")
            cp = CompanionCheckpointEntry(**cp_raw) if isinstance(cp_raw, dict) else None
            req = CompanionChatRequest(
                game=CompanionGameContext(
                    id=int(case["igdb_id"]),
                    name=str(case["game_name"]),
                    status=str(case.get("game_status", "playing")),  # type: ignore[arg-type]
                ),
                latest_checkpoint=cp,
                messages=[CompanionMessage(role="user", content=str(case["query"]))],
                spoiler_mode="strict",
                hint_level="guided",
                stream=False,
            )
            for label, svc in (("rag_enabled", openrouter_rag), ("rag_disabled", openrouter_norag)):
                if spent_usd >= budget_usd:
                    raise RuntimeError(f"Evaluation budget cap (${budget_usd:.4f}) reached during A/B run.")
                t0 = time.perf_counter()
                try:
                    resp = await svc.chat_buffered(req, user_id=f"eval-{label}")
                    lat = round((time.perf_counter() - t0) * 1000, 2)
                    spent_usd += resp.usage.estimated_cost_usd
                    req_kws = case.get("required_fact_keywords", [])
                    hits = len(_contains_any_keyword(resp.content, req_kws))
                    leaked = len(_contains_any_keyword(resp.content, case.get("prohibited_keywords", []))) > 0
                    ab_rows.append(
                        GenerationComparisonRow(
                            id=cid,
                            mode=label,
                            model_used=resp.model,
                            grounding_status=resp.grounding_status,
                            citations_count=len(resp.citations),
                            heuristic_keyword_hits=hits,
                            heuristic_keyword_total=len(req_kws),
                            spoiler_leaked=leaked,
                            latency_ms=lat,
                            cost_usd=resp.usage.estimated_cost_usd,
                            response_excerpt=resp.content[:220].replace("\n", " "),
                        )
                    )
                except CompanionError as exc:
                    lat = round((time.perf_counter() - t0) * 1000, 2)
                    ab_rows.append(
                        GenerationComparisonRow(
                            id=cid,
                            mode=label,
                            model_used=f"error:{exc.code}",
                            grounding_status="error",
                            citations_count=0,
                            heuristic_keyword_hits=0,
                            heuristic_keyword_total=len(case.get("required_fact_keywords", [])),
                            spoiler_leaked=False,
                            latency_ms=lat,
                            cost_usd=0.0,
                            response_excerpt=exc.detail,
                        )
                    )

    return {
        "mode": mode,
        "budget_cap_usd": budget_usd,
        "total_actual_cost_usd": round(spent_usd, 8),
        "summary": summarize_case_results(case_results),
        "heuristic_note": "required_fact_keywords hits are deterministic heuristics, NOT human-reviewed factual accuracy.",
        "cases": [asdict(r) for r in case_results],
        "ab_comparison": [asdict(r) for r in ab_rows],
    }


async def _cli_main() -> None:
    parser = argparse.ArgumentParser(description="Checkpoint AI RAG Evaluation Runner")
    parser.add_argument("--mode", choices=("deterministic", "live"), default="deterministic")
    parser.add_argument("--budget-usd", type=float, default=0.02)
    args = parser.parse_args()

    settings = get_settings()
    dataset = load_eval_dataset()
    if args.mode == "deterministic":
        report = await run_evaluation(settings=settings, dataset=dataset, mode="deterministic", budget_usd=args.budget_usd)
        print(json.dumps(report, indent=2))
        return

    emb = OpenRouterEmbeddingService(settings)
    rag = RagRetrievalService(settings, emb)
    or_rag = OpenRouterService(settings, rag_service=rag)
    or_norag = OpenRouterService(settings, rag_service=None)
    try:
        report = await run_evaluation(
            settings=settings,
            dataset=dataset,
            mode="live",
            budget_usd=args.budget_usd,
            rag_service=rag,
            openrouter_rag=or_rag,
            openrouter_norag=or_norag,
        )
        print(json.dumps(report, indent=2))
    finally:
        await or_rag.close()
        await or_norag.close()
        await rag.close()
        await emb.close()


if __name__ == "__main__":
    asyncio.run(_cli_main())
