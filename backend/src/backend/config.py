"""Application configuration loaded from environment variables."""

from dataclasses import dataclass
import os
from pathlib import Path

from dotenv import load_dotenv

# Load backend/.env if present (does not override already-set process env vars)
_BACKEND_DIR = Path(__file__).resolve().parents[2]
load_dotenv(_BACKEND_DIR / ".env", override=False)


def _parse_origins(raw_origins: str) -> list[str]:
    return [origin.strip() for origin in raw_origins.split(",") if origin.strip()]


def _parse_int(name: str, default: int) -> int:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        return max(1, int(raw))
    except ValueError:
        return default


def _parse_float(name: str, default: float) -> float:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        return max(1.0, float(raw))
    except ValueError:
        return default


@dataclass(frozen=True)
class Settings:
    """Runtime settings for the Checkpoint AI backend."""

    app_name: str
    app_env: str
    cors_origins: list[str]
    twitch_client_id: str
    twitch_client_secret: str
    igdb_search_cache_ttl_seconds: int
    igdb_detail_cache_ttl_seconds: int
    igdb_timeout_seconds: float
    openrouter_api_key: str = ""
    openrouter_model: str = "openrouter/free"
    openrouter_fallback_model: str = ""
    openrouter_max_tokens: int = 700
    openrouter_eval_budget_usd: float = 2.0
    openrouter_max_rpm: int = 15
    openrouter_timeout_seconds: float = 30.0
    app_public_url: str = "http://localhost:5173"
    supabase_url: str = ""
    supabase_jwt_audience: str = "authenticated"
    supabase_jwks_cache_ttl_seconds: int = 300
    supabase_jwks_timeout_seconds: float = 5.0
    supabase_service_role_key: str = ""
    catalog_max_rpm: int = 20
    embedding_model: str = "openai/text-embedding-3-small"
    embedding_dimensions: int = 1536
    embedding_timeout_seconds: float = 20.0
    embedding_batch_size: int = 16
    embedding_max_retries: int = 2
    rag_top_k: int = 3
    rag_similarity_threshold: float = 0.25
    rag_timeout_seconds: float = 6.0


def get_settings() -> Settings:
    """Return application settings with local development defaults."""
    return Settings(
        app_name=os.getenv("APP_NAME", "Checkpoint AI API"),
        app_env=os.getenv("APP_ENV", "development"),
        cors_origins=_parse_origins(
            os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
        ),
        twitch_client_id=os.getenv("TWITCH_CLIENT_ID", "").strip(),
        twitch_client_secret=os.getenv("TWITCH_CLIENT_SECRET", "").strip(),
        igdb_search_cache_ttl_seconds=_parse_int("IGDB_SEARCH_CACHE_TTL_SECONDS", 300),
        igdb_detail_cache_ttl_seconds=_parse_int("IGDB_DETAIL_CACHE_TTL_SECONDS", 1800),
        igdb_timeout_seconds=_parse_float("IGDB_TIMEOUT_SECONDS", 10.0),
        openrouter_api_key=os.getenv("OPENROUTER_API_KEY", "").strip(),
        openrouter_model=os.getenv("OPENROUTER_MODEL", "openrouter/free").strip(),
        openrouter_fallback_model=os.getenv("OPENROUTER_FALLBACK_MODEL", "").strip(),
        openrouter_max_tokens=_parse_int("OPENROUTER_MAX_TOKENS", 700),
        openrouter_eval_budget_usd=_parse_float("OPENROUTER_EVAL_BUDGET_USD", 2.0),
        openrouter_max_rpm=_parse_int("OPENROUTER_MAX_RPM", 15),
        openrouter_timeout_seconds=_parse_float("OPENROUTER_TIMEOUT_SECONDS", 30.0),
        app_public_url=os.getenv("APP_PUBLIC_URL", "http://localhost:5173").strip().rstrip("/")
        or "http://localhost:5173",
        supabase_url=os.getenv("SUPABASE_URL", "").strip().rstrip("/"),
        supabase_jwt_audience=os.getenv("SUPABASE_JWT_AUDIENCE", "authenticated").strip() or "authenticated",
        supabase_jwks_cache_ttl_seconds=_parse_int("SUPABASE_JWKS_CACHE_TTL_SECONDS", 300),
        supabase_jwks_timeout_seconds=_parse_float("SUPABASE_JWKS_TIMEOUT_SECONDS", 5.0),
        supabase_service_role_key=os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip(),
        catalog_max_rpm=_parse_int("CATALOG_MAX_RPM", 20),
        embedding_model=os.getenv("EMBEDDING_MODEL", "openai/text-embedding-3-small").strip()
        or "openai/text-embedding-3-small",
        embedding_dimensions=_parse_int("EMBEDDING_DIMENSIONS", 1536),
        embedding_timeout_seconds=_parse_float("EMBEDDING_TIMEOUT_SECONDS", 20.0),
        embedding_batch_size=_parse_int("EMBEDDING_BATCH_SIZE", 16),
        embedding_max_retries=_parse_int("EMBEDDING_MAX_RETRIES", 2),
        rag_top_k=min(10, _parse_int("RAG_TOP_K", 3)),
        rag_similarity_threshold=min(1.0, max(0.0, float(os.getenv("RAG_SIMILARITY_THRESHOLD", "0.25") or "0.25"))),
        rag_timeout_seconds=_parse_float("RAG_TIMEOUT_SECONDS", 6.0),
    )
