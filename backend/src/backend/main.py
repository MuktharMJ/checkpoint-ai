"""FastAPI application entrypoint for Checkpoint AI."""

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend.auth import SupabaseJWTVerifier
from backend.config import Settings, get_settings
from backend.routers.companion import router as companion_router
from backend.routers.games import router as games_router
from backend.services.embeddings import OpenRouterEmbeddingService
from backend.services.igdb import IGDBService
from backend.services.openrouter import OpenRouterService
from backend.services.rag_retrieval import RagRetrievalService
from backend.services.supabase_catalog import SupabaseCatalogService


def create_app(
    settings: Settings | None = None,
    igdb_service: IGDBService | None = None,
    openrouter_service: OpenRouterService | None = None,
    jwt_verifier: SupabaseJWTVerifier | None = None,
    catalog_service: SupabaseCatalogService | None = None,
) -> FastAPI:
    """Create and configure the FastAPI application instance."""
    resolved_settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(application: FastAPI):
        owned_igdb = igdb_service is None
        owned_openrouter = openrouter_service is None
        owned_verifier = jwt_verifier is None
        owned_catalog = catalog_service is None
        owned_embeddings = openrouter_service is None
        owned_rag = openrouter_service is None

        embedding_svc = OpenRouterEmbeddingService(resolved_settings) if owned_embeddings else None
        rag_svc = (
            RagRetrievalService(resolved_settings, embedding_svc)
            if owned_rag and embedding_svc is not None
            else None
        )

        application.state.igdb_service = igdb_service or IGDBService(resolved_settings)
        application.state.openrouter_service = openrouter_service or OpenRouterService(
            resolved_settings,
            rag_service=rag_svc,
        )
        application.state.jwt_verifier = jwt_verifier or SupabaseJWTVerifier(resolved_settings)
        application.state.catalog_service = catalog_service or SupabaseCatalogService(
            resolved_settings
        )
        try:
            yield
        finally:
            if owned_igdb:
                await application.state.igdb_service.close()
            if owned_openrouter:
                await application.state.openrouter_service.close()
            if rag_svc is not None:
                await rag_svc.close()
            if embedding_svc is not None:
                await embedding_svc.close()
            if owned_verifier:
                await application.state.jwt_verifier.close()
            if owned_catalog:
                await application.state.catalog_service.close()

    application = FastAPI(
        title=resolved_settings.app_name,
        version="0.1.0",
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    max_api_body_bytes = 65536

    @application.middleware("http")
    async def limit_request_body_size(request: Request, call_next):
        if request.url.path.startswith("/api/") and request.method in {"POST", "PUT", "PATCH"}:
            content_length = request.headers.get("content-length")
            if content_length and content_length.isdigit() and int(content_length) > max_api_body_bytes:
                return JSONResponse(
                    status_code=413,
                    content={"detail": "Request payload exceeds 64 KB limit."},
                )
            body = await request.body()
            if len(body) > max_api_body_bytes:
                return JSONResponse(
                    status_code=413,
                    content={"detail": "Request payload exceeds 64 KB limit."},
                )
        return await call_next(request)

    @application.get("/health", tags=["system"])
    def health_check() -> dict[str, str]:
        """Return service health status for local verification and monitoring."""
        return {
            "status": "ok",
            "service": "checkpoint-ai-backend",
            "environment": resolved_settings.app_env,
        }

    application.include_router(games_router)
    application.include_router(companion_router)

    return application


app = create_app()
