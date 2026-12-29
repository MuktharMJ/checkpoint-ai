"""Configurable asynchronous OpenRouter embedding service with batching, retries, and validation."""

import asyncio
from dataclasses import dataclass
import math
from typing import Any

import httpx

from backend.config import Settings

OPENROUTER_EMBEDDINGS_URL = "https://openrouter.ai/api/v1/embeddings"
EXPECTED_EMBEDDING_DIMENSIONS = 1536

# Per-1M-token USD pricing for supported embedding models
_EMBEDDING_PRICING_PER_1M: dict[str, float] = {
    "openai/text-embedding-3-small": 0.02,
    "openai/text-embedding-3-small:batch": 0.01,
    "openai/text-embedding-3-large": 0.13,
}

_RETRYABLE_STATUS_CODES = {429, 502, 503, 504}


class EmbeddingError(Exception):
    """Structured error raised during embedding generation."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


@dataclass(frozen=True)
class EmbeddingBatchResult:
    """Validated vector embeddings and usage accounting for an input list."""

    embeddings: list[list[float]]
    model: str
    dimensions: int
    total_tokens: int
    estimated_cost_usd: float


def estimate_embedding_cost_usd(model: str, total_tokens: int) -> float:
    """Estimate USD cost for embedding tokens using documented model rates."""
    rate = _EMBEDDING_PRICING_PER_1M.get(model, 0.05)
    return round((max(0, total_tokens) / 1_000_000) * rate, 8)


class OpenRouterEmbeddingService:
    """Async OpenRouter `/api/v1/embeddings` client with batching, timeouts, and bounded retries."""

    def __init__(self, settings: Settings, http_client: httpx.AsyncClient | None = None) -> None:
        if settings.embedding_dimensions != EXPECTED_EMBEDDING_DIMENSIONS:
            raise EmbeddingError(
                500,
                f"EMBEDDING_DIMENSIONS must be {EXPECTED_EMBEDDING_DIMENSIONS} to match vector(1536).",
            )
        self._settings = settings
        self._owns_client = http_client is None
        self._http = http_client or httpx.AsyncClient(
            timeout=httpx.Timeout(settings.embedding_timeout_seconds)
        )

    async def close(self) -> None:
        if self._owns_client:
            await self._http.aclose()

    def _validate_vector(self, raw_vector: Any) -> list[float]:
        if not isinstance(raw_vector, list) or len(raw_vector) != self._settings.embedding_dimensions:
            raise EmbeddingError(
                502,
                f"Embedding vector length mismatch (expected {self._settings.embedding_dimensions}).",
            )
        cleaned: list[float] = []
        for value in raw_vector:
            if not isinstance(value, (int, float)) or isinstance(value, bool):
                raise EmbeddingError(502, "Embedding vector contained non-numeric values.")
            fval = float(value)
            if not math.isfinite(fval):
                raise EmbeddingError(502, "Embedding vector contained non-finite values.")
            cleaned.append(fval)
        return cleaned

    async def _embed_single_batch(self, texts: list[str]) -> tuple[list[list[float]], int]:
        headers = {
            "Authorization": f"Bearer {self._settings.openrouter_api_key}",
            "Content-Type": "application/json",
            "HTTP-Referer": "http://localhost:5173",
            "X-Title": "Checkpoint AI",
        }
        payload: dict[str, Any] = {
            "model": self._settings.embedding_model,
            "input": texts,
            "dimensions": self._settings.embedding_dimensions,
        }

        max_attempts = max(1, self._settings.embedding_max_retries + 1)
        last_error: EmbeddingError | None = None

        for attempt in range(max_attempts):
            try:
                response = await self._http.post(
                    OPENROUTER_EMBEDDINGS_URL,
                    headers=headers,
                    json=payload,
                )
            except httpx.TimeoutException as exc:
                last_error = EmbeddingError(504, "Embedding request timed out.")
                if attempt + 1 < max_attempts:
                    await asyncio.sleep(0.25 * (2**attempt))
                    continue
                raise last_error from exc
            except httpx.HTTPError as exc:
                last_error = EmbeddingError(502, "Embedding network request failed.")
                if attempt + 1 < max_attempts:
                    await asyncio.sleep(0.25 * (2**attempt))
                    continue
                raise last_error from exc

            if response.status_code in _RETRYABLE_STATUS_CODES and attempt + 1 < max_attempts:
                await asyncio.sleep(0.25 * (2**attempt))
                continue

            if response.status_code == 401:
                raise EmbeddingError(502, "Embedding provider rejected credentials.")
            if response.status_code == 402:
                raise EmbeddingError(402, "Embedding provider credit limit reached.")
            if response.status_code == 429:
                raise EmbeddingError(429, "Embedding provider rate limit exceeded.")
            if response.status_code >= 400:
                raise EmbeddingError(502, f"Embedding provider error (HTTP {response.status_code}).")

            try:
                body = response.json()
            except ValueError as exc:
                raise EmbeddingError(502, "Embedding provider returned invalid JSON.") from exc

            items = body.get("data")
            if not isinstance(items, list) or len(items) != len(texts):
                raise EmbeddingError(502, "Embedding response count did not match batch size.")

            # Preserve input ordering using OpenAI/OpenRouter `index` field when present
            ordered = sorted(
                items,
                key=lambda item: item.get("index", 0) if isinstance(item, dict) else 0,
            )
            vectors = [
                self._validate_vector(item.get("embedding") if isinstance(item, dict) else None)
                for item in ordered
            ]
            usage = body.get("usage") if isinstance(body.get("usage"), dict) else {}
            tokens = usage.get("total_tokens") or usage.get("prompt_tokens") or 0
            if not isinstance(tokens, int) or tokens < 0:
                tokens = 0
            return vectors, tokens

        raise last_error or EmbeddingError(502, "Embedding request failed.")

    async def embed_texts(self, texts: list[str]) -> EmbeddingBatchResult:
        """Generate validated embeddings for a list of non-empty strings using configured batches."""
        if not self._settings.openrouter_api_key:
            raise EmbeddingError(503, "OpenRouter API key is not configured for embeddings.")
        if not texts:
            return EmbeddingBatchResult(
                embeddings=[],
                model=self._settings.embedding_model,
                dimensions=self._settings.embedding_dimensions,
                total_tokens=0,
                estimated_cost_usd=0.0,
            )

        normalized: list[str] = []
        for idx, text in enumerate(texts):
            if not isinstance(text, str) or not text.strip():
                raise EmbeddingError(400, f"Embedding input at index {idx} must be a non-empty string.")
            normalized.append(text.strip())

        batch_size = max(1, self._settings.embedding_batch_size)
        all_vectors: list[list[float]] = []
        total_tokens = 0

        for start in range(0, len(normalized), batch_size):
            batch = normalized[start : start + batch_size]
            vectors, tokens = await self._embed_single_batch(batch)
            all_vectors.extend(vectors)
            total_tokens += tokens

        return EmbeddingBatchResult(
            embeddings=all_vectors,
            model=self._settings.embedding_model,
            dimensions=self._settings.embedding_dimensions,
            total_tokens=total_tokens,
            estimated_cost_usd=estimate_embedding_cost_usd(self._settings.embedding_model, total_tokens),
        )
