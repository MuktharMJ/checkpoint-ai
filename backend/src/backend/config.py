"""Application configuration loaded from environment variables."""

from dataclasses import dataclass
import os


def _parse_origins(raw_origins: str) -> list[str]:
    return [origin.strip() for origin in raw_origins.split(",") if origin.strip()]


@dataclass(frozen=True)
class Settings:
    """Runtime settings for the Checkpoint AI backend."""

    app_name: str
    app_env: str
    cors_origins: list[str]


def get_settings() -> Settings:
    """Return application settings with local development defaults."""
    return Settings(
        app_name=os.getenv("APP_NAME", "Checkpoint AI API"),
        app_env=os.getenv("APP_ENV", "development"),
        cors_origins=_parse_origins(
            os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
        ),
    )
