"""Trusted backend-only service for upserting canonical IGDB metadata into public.games."""

import asyncio
from collections import defaultdict, deque
import time

import httpx

from backend.config import Settings
from backend.schemas.game import GameDetail


class CatalogError(Exception):
    """Structured error raised during shared game catalog operations."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


class SupabaseCatalogService:
    """
    Server-only service-role client restricted exclusively to upserting canonical
    IGDB metadata into `public.games`. Never accepts arbitrary client metadata.
    """

    def __init__(self, settings: Settings, http_client: httpx.AsyncClient | None = None) -> None:
        self._settings = settings
        self._owns_client = http_client is None
        self._http = http_client or httpx.AsyncClient(timeout=httpx.Timeout(10.0))
        self._rate_lock = asyncio.Lock()
        self._user_requests: dict[str, deque[float]] = defaultdict(deque)

    async def close(self) -> None:
        if self._owns_client:
            await self._http.aclose()

    async def _enforce_rate_limit(self, user_id: str) -> None:
        async with self._rate_lock:
            now = time.monotonic()
            bucket = self._user_requests[user_id]
            while bucket and (now - bucket[0]) >= 60.0:
                bucket.popleft()
            if len(bucket) >= self._settings.catalog_max_rpm:
                raise CatalogError(429, "Catalog sync rate limit exceeded. Please try again shortly.")
            bucket.append(now)

    async def upsert_game(self, user_id: str, game: GameDetail) -> None:
        """Persist canonical IGDB metadata to `public.games` using service_role."""
        if not self._settings.supabase_url or not self._settings.supabase_service_role_key:
            raise CatalogError(503, "Supabase catalog service is not configured on the backend.")

        await self._enforce_rate_limit(user_id)

        endpoint = f"{self._settings.supabase_url}/rest/v1/games"
        headers = {
            "apikey": self._settings.supabase_service_role_key,
            "Authorization": f"Bearer {self._settings.supabase_service_role_key}",
            "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates,return=minimal",
        }
        row = {
            "igdb_id": game.id,
            "name": game.name,
            "slug": game.slug,
            "cover_url": game.cover_url,
            "cover_url_2x": game.cover_url_2x,
            "release_date": game.release_date,
            "release_year": game.release_year,
            "genres": game.genres,
            "platforms": [p.model_dump() for p in game.platforms],
            "summary": game.summary,
            "igdb_url": game.igdb_url,
        }

        try:
            response = await self._http.post(
                endpoint,
                params={"on_conflict": "igdb_id"},
                headers=headers,
                json=row,
            )
            if response.status_code >= 400:
                raise CatalogError(502, f"Unable to persist shared catalog entry (HTTP {response.status_code}).")
        except httpx.HTTPError as exc:
            raise CatalogError(502, "Shared catalog persistence request failed.") from exc
