"""FastAPI application entrypoint for Checkpoint AI."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.config import Settings, get_settings
from backend.routers.games import router as games_router
from backend.services.igdb import IGDBService


def create_app(
    settings: Settings | None = None,
    igdb_service: IGDBService | None = None,
) -> FastAPI:
    """Create and configure the FastAPI application instance."""
    resolved_settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(application: FastAPI):
        if igdb_service is not None:
            application.state.igdb_service = igdb_service
            yield
        else:
            service = IGDBService(resolved_settings)
            application.state.igdb_service = service
            try:
                yield
            finally:
                await service.close()

    application = FastAPI(
        title=resolved_settings.app_name,
        version="0.1.0",
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.get("/health", tags=["system"])
    def health_check() -> dict[str, str]:
        """Return service health status for local verification and monitoring."""
        return {
            "status": "ok",
            "service": "checkpoint-ai-backend",
            "environment": resolved_settings.app_env,
        }

    application.include_router(games_router)

    return application


app = create_app()
