"""FastAPI routes for IGDB-backed game search and details."""

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request

from backend.schemas.game import GameDetail, GameSearchResponse
from backend.services.igdb import IGDBError, IGDBService

router = APIRouter(prefix="/api/games", tags=["games"])


def get_igdb_service(request: Request) -> IGDBService:
    """Resolve the application-scoped IGDBService instance."""
    return request.app.state.igdb_service


@router.get("/search", response_model=GameSearchResponse)
async def search_games(
    q: str = Query(..., min_length=2, max_length=100, description="Game title search query"),
    limit: int = Query(20, ge=1, le=50, description="Maximum items per page"),
    offset: int = Query(0, ge=0, description="Pagination offset"),
    igdb: IGDBService = Depends(get_igdb_service),
) -> GameSearchResponse:
    """Search IGDB games with server-side OAuth, rate limiting, and caching."""
    try:
        return await igdb.search_games(query=q, limit=limit, offset=offset)
    except IGDBError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc


@router.get("/{igdb_id}", response_model=GameDetail)
async def get_game_detail(
    igdb_id: int = Path(..., ge=1, description="IGDB numeric game ID"),
    igdb: IGDBService = Depends(get_igdb_service),
) -> GameDetail:
    """Retrieve game metadata (excluding storyline and screenshots) for a single IGDB game."""
    try:
        return await igdb.get_game_detail(igdb_id=igdb_id)
    except IGDBError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
