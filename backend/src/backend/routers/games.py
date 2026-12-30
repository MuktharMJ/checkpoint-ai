"""FastAPI routes for authenticated IGDB-backed game search, details, and catalog sync."""

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request

from backend.auth import AuthenticatedUser, get_current_user
from backend.schemas.game import GameDetail, GameSearchResponse, GameSummary
from backend.services.igdb import IGDBError, IGDBService
from backend.services.supabase_catalog import CatalogError, SupabaseCatalogService

router = APIRouter(prefix="/api/games", tags=["games"])


def get_igdb_service(request: Request) -> IGDBService:
    """Resolve the application-scoped IGDBService instance."""
    return request.app.state.igdb_service


def get_catalog_service(request: Request) -> SupabaseCatalogService:
    """Resolve the application-scoped SupabaseCatalogService instance."""
    return request.app.state.catalog_service


@router.get("/showcase", response_model=list[GameSummary])
async def get_showcase_games(
    igdb: IGDBService = Depends(get_igdb_service),
) -> list[GameSummary]:
    """Return cached curated flagship IGDB covers and landscape promotional art for public showcase."""
    try:
        return await igdb.get_showcase_games()
    except IGDBError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc


@router.get("/search", response_model=GameSearchResponse)
async def search_games(
    q: str = Query(..., min_length=2, max_length=100, description="Game title search query"),
    limit: int = Query(20, ge=1, le=50, description="Maximum items per page"),
    offset: int = Query(0, ge=0, description="Pagination offset"),
    _current_user: AuthenticatedUser = Depends(get_current_user),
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
    _current_user: AuthenticatedUser = Depends(get_current_user),
    igdb: IGDBService = Depends(get_igdb_service),
) -> GameDetail:
    """Retrieve game metadata (excluding storyline and screenshots) for a single IGDB game."""
    try:
        return await igdb.get_game_detail(igdb_id=igdb_id)
    except IGDBError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc


@router.post("/{igdb_id}/catalog", response_model=GameDetail)
async def sync_game_catalog(
    igdb_id: int = Path(..., ge=1, description="IGDB numeric game ID"),
    current_user: AuthenticatedUser = Depends(get_current_user),
    igdb: IGDBService = Depends(get_igdb_service),
    catalog: SupabaseCatalogService = Depends(get_catalog_service),
) -> GameDetail:
    """
    Fetch canonical metadata directly from IGDB and upsert `public.games` via
    trusted backend service-role credentials. Rejects arbitrary client metadata.
    """
    try:
        detail = await igdb.get_game_detail(igdb_id=igdb_id)
        await catalog.upsert_game(current_user.user_id, detail)
        return detail
    except IGDBError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    except CatalogError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
