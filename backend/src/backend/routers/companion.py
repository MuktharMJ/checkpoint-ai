"""FastAPI routes for the Spoiler-Aware AI Companion."""

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse

from backend.schemas.companion import (
    CompanionChatRequest,
    CompanionChatResponse,
    CompanionStatusResponse,
)
from backend.services.openrouter import CompanionError, OpenRouterService

router = APIRouter(prefix="/api/companion", tags=["companion"])


def get_openrouter_service(request: Request) -> OpenRouterService:
    """Resolve the application-scoped OpenRouterService instance."""
    return request.app.state.openrouter_service


@router.get("/status", response_model=CompanionStatusResponse)
async def companion_status(
    openrouter: OpenRouterService = Depends(get_openrouter_service),
) -> CompanionStatusResponse:
    """Return non-secret companion configuration and evaluation budget status."""
    return await openrouter.get_status()


@router.post("/chat", response_model=CompanionChatResponse)
async def companion_chat(
    payload: CompanionChatRequest,
    openrouter: OpenRouterService = Depends(get_openrouter_service),
):
    """Handle spoiler-aware companion chat (buffered in strict mode, SSE-capable)."""
    try:
        if not payload.stream:
            return await openrouter.chat_buffered(payload)

        if payload.spoiler_mode == "strict":
            # Validate credentials/budget before opening the SSE response
            result = await openrouter.chat_buffered(payload)

            async def _strict_sse():
                import json

                yield f"event: delta\ndata: {json.dumps({'content': result.content, 'spoiler_check_flagged': result.spoiler_check_flagged}, ensure_ascii=True)}\n\n"
                yield f"event: usage\ndata: {json.dumps(result.usage.model_dump(), ensure_ascii=True)}\n\n"
                yield f"event: done\ndata: {json.dumps({'finish_reason': 'stop', 'model': result.model, 'buffered': True}, ensure_ascii=True)}\n\n"

            return StreamingResponse(
                _strict_sse(),
                media_type="text/event-stream",
                headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
            )

        return StreamingResponse(
            openrouter.chat_stream(payload),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )
    except CompanionError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
