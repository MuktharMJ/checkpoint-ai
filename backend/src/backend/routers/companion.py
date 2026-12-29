"""FastAPI routes for the Spoiler-Aware AI Companion."""

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse

from backend.auth import AuthenticatedUser, get_current_user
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
    current_user: AuthenticatedUser = Depends(get_current_user),
    openrouter: OpenRouterService = Depends(get_openrouter_service),
) -> CompanionStatusResponse:
    """Return non-secret companion configuration and user/global budget status."""
    return await openrouter.get_status(user_id=current_user.user_id)


@router.post("/chat", response_model=CompanionChatResponse)
async def companion_chat(
    payload: CompanionChatRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    openrouter: OpenRouterService = Depends(get_openrouter_service),
):
    """Handle spoiler-aware companion chat (buffered in strict mode, SSE-capable)."""
    try:
        if not payload.stream:
            return await openrouter.chat_buffered(payload, user_id=current_user.user_id)

        if payload.spoiler_mode == "strict":
            # Validate credentials/budget before opening the SSE response
            result = await openrouter.chat_buffered(payload, user_id=current_user.user_id)

            async def _strict_sse():
                import json

                yield f"event: delta\ndata: {json.dumps({'content': result.content, 'spoiler_check_flagged': result.spoiler_check_flagged}, ensure_ascii=True)}\n\n"
                yield f"event: usage\ndata: {json.dumps(result.usage.model_dump(), ensure_ascii=True)}\n\n"
                yield f"event: done\ndata: {json.dumps({'finish_reason': 'stop', 'model': result.model, 'buffered': True, 'grounding_status': result.grounding_status, 'grounding_note': result.grounding_note, 'citations': [c.model_dump() for c in result.citations]}, ensure_ascii=True)}\n\n"

            return StreamingResponse(
                _strict_sse(),
                media_type="text/event-stream",
                headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
            )

        return StreamingResponse(
            openrouter.chat_stream(payload, user_id=current_user.user_id),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )
    except CompanionError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
