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
    )
