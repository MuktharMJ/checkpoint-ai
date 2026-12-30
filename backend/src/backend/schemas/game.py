"""Pydantic response schemas for normalized IGDB game metadata."""

from pydantic import BaseModel, Field


class PlatformInfo(BaseModel):
    """Normalized gaming platform representation."""

    name: str
    abbreviation: str | None = None


class GameSummary(BaseModel):
    """Game summary for search and discovery grids (excludes storyline and screenshots)."""

    id: int
    name: str
    slug: str | None = None
    release_date: str | None = None
    release_year: int | None = None
    genres: list[str] = Field(default_factory=list)
    platforms: list[PlatformInfo] = Field(default_factory=list)
    cover_url: str | None = None
    cover_url_2x: str | None = None
    artwork_url: str | None = None
    igdb_url: str | None = None


class GameDetail(GameSummary):
    """Game detail view (excludes storyline and screenshots)."""

    summary: str | None = None


class GameSearchResponse(BaseModel):
    """Paginated game search payload."""

    query: str
    limit: int
    offset: int
    has_more: bool
    items: list[GameSummary] = Field(default_factory=list)
