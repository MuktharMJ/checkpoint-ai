"""Server-side IGDB v4 & Twitch OAuth2 client with rate limiting and bounded caching."""

import asyncio
from collections import OrderedDict
from datetime import datetime, timezone
import logging
import re
import time
from typing import Any

import httpx

from backend.config import Settings
from backend.schemas.game import GameDetail, GameSearchResponse, GameSummary, PlatformInfo

logger = logging.getLogger(__name__)

TWITCH_TOKEN_URL = "https://id.twitch.tv/oauth2/token"
IGDB_GAMES_URL = "https://api.igdb.com/v4/games"
IGDB_IMAGE_BASE = "https://images.igdb.com/igdb/image/upload"

_GAME_FIELDS = (
    "id,name,slug,summary,first_release_date,game_type,"
    "genres.name,platforms.name,platforms.abbreviation,"
    "cover.image_id,artworks.image_id,artworks.width,artworks.height,url"
)
_SHOWCASE_IGDB_IDS = (7331, 119133, 113112, 19560, 14593, 7346)
_GAME_TYPE_UPDATE_OR_PATCH = 14
_MAIN_GAME_TYPE = 0
_PRIMARY_RELEASE_TYPES = {4, 8, 9, 10}  # standalone_expansion, remake, remaster, expanded_game
_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]")


class IGDBError(Exception):
    """Domain error mapped to clean HTTP responses by FastAPI routes."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


class BoundedTTLCache:
    """In-memory bounded LRU + TTL cache."""

    def __init__(self, max_size: int, ttl_seconds: int) -> None:
        self._max_size = max(1, max_size)
        self._ttl_seconds = max(1, ttl_seconds)
        self._store: OrderedDict[Any, tuple[float, Any]] = OrderedDict()

    def get(self, key: Any) -> Any | None:
        entry = self._store.get(key)
        if entry is None:
            return None
        expires_at, value = entry
        if time.monotonic() >= expires_at:
            self._store.pop(key, None)
            return None
        self._store.move_to_end(key)
        return value

    def set(self, key: Any, value: Any) -> None:
        expires_at = time.monotonic() + self._ttl_seconds
        self._store[key] = (expires_at, value)
        self._store.move_to_end(key)
        while len(self._store) > self._max_size:
            self._store.popitem(last=False)


def sanitize_apicalypse_search(raw_query: str) -> str:
    """Strip control characters and escape Apicalypse string delimiters."""
    cleaned = _CONTROL_CHARS_RE.sub(" ", raw_query).strip()
    cleaned = re.sub(r"\s+", " ", cleaned)
    if len(cleaned) < 2:
        raise IGDBError(422, "Search query must contain at least 2 printable characters.")
    if len(cleaned) > 100:
        cleaned = cleaned[:100].strip()
    return cleaned.replace("\\", "\\\\").replace('"', '\\"')


def _build_cover_urls(cover: dict[str, Any] | None) -> tuple[str | None, str | None]:
    if not isinstance(cover, dict):
        return None, None
    image_id = cover.get("image_id")
    if not image_id or not isinstance(image_id, str):
        return None, None
    return (
        f"{IGDB_IMAGE_BASE}/t_cover_big/{image_id}.jpg",
        f"{IGDB_IMAGE_BASE}/t_cover_big_2x/{image_id}.jpg",
    )


def _select_artwork_url(artworks: Any) -> str | None:
    """Pick a landscape official promotional artwork URL from IGDB artworks (excludes screenshots)."""
    if not isinstance(artworks, list):
        return None

    fallback_id: str | None = None
    for item in artworks:
        if not isinstance(item, dict):
            continue
        image_id = item.get("image_id")
        if not image_id or not isinstance(image_id, str):
            continue
        width = item.get("width")
        height = item.get("height")
        if isinstance(width, (int, float)) and isinstance(height, (int, float)) and width > height:
            return f"{IGDB_IMAGE_BASE}/t_1080p/{image_id}.jpg"
        if fallback_id is None and (not isinstance(width, (int, float)) or not isinstance(height, (int, float))):
            fallback_id = image_id

    return f"{IGDB_IMAGE_BASE}/t_1080p/{fallback_id}.jpg" if fallback_id else None


def _format_release_date(timestamp: int | float | None) -> tuple[str | None, int | None]:
    if not isinstance(timestamp, (int, float)):
        return None, None
    dt = datetime.fromtimestamp(timestamp, tz=timezone.utc)
    return dt.strftime("%Y-%m-%d"), dt.year


def _normalize_platforms(raw_platforms: Any) -> list[PlatformInfo]:
    if not isinstance(raw_platforms, list):
        return []
    platforms: list[PlatformInfo] = []
    for item in raw_platforms:
        if isinstance(item, dict) and isinstance(item.get("name"), str):
            abbr = item.get("abbreviation") if isinstance(item.get("abbreviation"), str) else None
            platforms.append(PlatformInfo(name=item["name"], abbreviation=abbr))
    return platforms


def _resolve_game_type(raw: dict[str, Any]) -> int | None:
    """Return IGDB game_type, falling back to legacy category when present."""
    game_type = raw.get("game_type")
    if isinstance(game_type, int):
        return game_type
    category = raw.get("category")
    return category if isinstance(category, int) else None


def _game_type_priority(raw: dict[str, Any]) -> int:
    """Rank main games first, followed by major standalone releases, then add-ons."""
    game_type = _resolve_game_type(raw)
    if game_type == _MAIN_GAME_TYPE:
        return 0
    if game_type in _PRIMARY_RELEASE_TYPES:
        return 1
    return 2
def _normalize_genres(raw_genres: Any) -> list[str]:
    if not isinstance(raw_genres, list):
        return []
    return [g["name"] for g in raw_genres if isinstance(g, dict) and isinstance(g.get("name"), str)]


def _to_game_summary(raw: dict[str, Any]) -> GameSummary:
    release_date, release_year = _format_release_date(raw.get("first_release_date"))
    cover_url, cover_url_2x = _build_cover_urls(raw.get("cover"))
    return GameSummary(
        id=int(raw["id"]),
        name=str(raw.get("name", "Untitled")),
        slug=raw.get("slug") if isinstance(raw.get("slug"), str) else None,
        release_date=release_date,
        release_year=release_year,
        genres=_normalize_genres(raw.get("genres")),
        platforms=_normalize_platforms(raw.get("platforms")),
        cover_url=cover_url,
        cover_url_2x=cover_url_2x,
        artwork_url=_select_artwork_url(raw.get("artworks")),
        igdb_url=raw.get("url") if isinstance(raw.get("url"), str) else None,
    )


def _to_game_detail(raw: dict[str, Any]) -> GameDetail:
    summary_model = _to_game_summary(raw)
    summary_text = raw.get("summary") if isinstance(raw.get("summary"), str) else None
    return GameDetail(**summary_model.model_dump(), summary=summary_text)


class IGDBService:
    """Manages Twitch OAuth tokens, IGDB rate limits, retries, and bounded TTL caching."""

    def __init__(
        self,
        settings: Settings,
        http_client: httpx.AsyncClient | None = None,
        min_request_interval: float = 0.26,
    ) -> None:
        self._settings = settings
        self._owns_client = http_client is None
        self._client = http_client or httpx.AsyncClient(timeout=settings.igdb_timeout_seconds)

        self._token_lock = asyncio.Lock()
        self._access_token: str | None = None
        self._token_expires_at: float = 0.0

        self._rate_lock = asyncio.Lock()
        self._concurrency_sem = asyncio.Semaphore(4)
        self._min_interval = max(0.0, min_request_interval)
        self._last_request_at: float = 0.0

        self._search_cache = BoundedTTLCache(
            max_size=256, ttl_seconds=settings.igdb_search_cache_ttl_seconds
        )
        self._detail_cache = BoundedTTLCache(
            max_size=512, ttl_seconds=settings.igdb_detail_cache_ttl_seconds
        )
        self._showcase_cache = BoundedTTLCache(max_size=1, ttl_seconds=3600)

    async def close(self) -> None:
        if self._owns_client:
            await self._client.aclose()

    def _require_credentials(self) -> tuple[str, str]:
        if not self._settings.twitch_client_id or not self._settings.twitch_client_secret:
            raise IGDBError(
                503,
                "IGDB integration is not configured. Set TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET on the backend.",
            )
        return self._settings.twitch_client_id, self._settings.twitch_client_secret

    async def _get_access_token(self, force_refresh: bool = False) -> str:
        client_id, client_secret = self._require_credentials()

        async with self._token_lock:
            now = time.monotonic()
            if not force_refresh and self._access_token and now < self._token_expires_at:
                return self._access_token

            try:
                response = await self._client.post(
                    TWITCH_TOKEN_URL,
                    data={
                        "client_id": client_id,
                        "client_secret": client_secret,
                        "grant_type": "client_credentials",
                    },
                )
            except httpx.HTTPError as exc:
                logger.warning("Twitch OAuth token request failed: %s", type(exc).__name__)
                raise IGDBError(502, "Failed to reach Twitch authentication service.") from exc

            if response.status_code != 200:
                logger.warning("Twitch OAuth returned unexpected status %s", response.status_code)
                raise IGDBError(502, "Twitch authentication failed. Verify server credentials.")

            payload = response.json()
            token = payload.get("access_token")
            expires_in = payload.get("expires_in", 3600)
            if not isinstance(token, str) or not token:
                raise IGDBError(502, "Invalid token response from Twitch authentication service.")

            ttl = max(60.0, float(expires_in) - 60.0)
            self._access_token = token
            self._token_expires_at = time.monotonic() + ttl
            return token

    async def _acquire_rate_slot(self) -> None:
        async with self._rate_lock:
            now = time.monotonic()
            wait_for = self._min_interval - (now - self._last_request_at)
            if wait_for > 0:
                await asyncio.sleep(wait_for)
            self._last_request_at = time.monotonic()

    async def _post_igdb(self, query: str) -> list[dict[str, Any]]:
        client_id, _ = self._require_credentials()
        max_attempts = 2
        force_refresh = False

        for attempt in range(max_attempts):
            token = await self._get_access_token(force_refresh=force_refresh)
            force_refresh = False

            async with self._concurrency_sem:
                await self._acquire_rate_slot()
                try:
                    response = await self._client.post(
                        IGDB_GAMES_URL,
                        headers={
                            "Client-ID": client_id,
                            "Authorization": f"Bearer {token}",
                            "Accept": "application/json",
                        },
                        content=query,
                    )
                except httpx.TimeoutException as exc:
                    logger.warning("IGDB request timed out on attempt %d", attempt + 1)
                    if attempt + 1 < max_attempts:
                        continue
                    raise IGDBError(504, "IGDB request timed out.") from exc
                except httpx.HTTPError as exc:
                    logger.warning("IGDB network error: %s", type(exc).__name__)
                    raise IGDBError(502, "Failed to reach IGDB service.") from exc

            if response.status_code == 401 and attempt + 1 < max_attempts:
                logger.info("IGDB returned 401; refreshing OAuth token and retrying")
                force_refresh = True
                continue

            if response.status_code == 429:
                logger.warning("IGDB rate limit hit (429) on attempt %d", attempt + 1)
                if attempt + 1 < max_attempts:
                    await asyncio.sleep(0.35)
                    continue
                raise IGDBError(429, "IGDB rate limit exceeded. Please retry shortly.")

            if response.status_code >= 500:
                logger.warning("IGDB upstream error %s on attempt %d", response.status_code, attempt + 1)
                if attempt + 1 < max_attempts:
                    continue
                raise IGDBError(502, "IGDB service is temporarily unavailable.")

            if response.status_code != 200:
                logger.warning("IGDB returned status %s", response.status_code)
                raise IGDBError(502, f"IGDB returned unexpected status {response.status_code}.")

            data = response.json()
            if not isinstance(data, list):
                raise IGDBError(502, "Unexpected response format from IGDB.")
            return data

        raise IGDBError(502, "Unable to complete IGDB request.")

    async def search_games(self, query: str, limit: int = 20, offset: int = 0) -> GameSearchResponse:
        escaped_query = sanitize_apicalypse_search(query)
        cache_key = (escaped_query.lower(), limit, offset)
        cached = self._search_cache.get(cache_key)
        if cached is not None:
            return cached

        apicalypse = (
            f'search "{escaped_query}"; '
            f"fields {_GAME_FIELDS}; "
            f"where (game_type != {_GAME_TYPE_UPDATE_OR_PATCH} | game_type = null); "
            f"limit {limit + 1}; "
            f"offset {offset};"
        )
        raw_items = await self._post_igdb(apicalypse)
        has_more = len(raw_items) > limit
        filtered = [
            item
            for item in raw_items[:limit]
            if isinstance(item, dict)
            and "id" in item
            and _resolve_game_type(item) != _GAME_TYPE_UPDATE_OR_PATCH
        ]
        filtered.sort(key=_game_type_priority)
        items = [_to_game_summary(item) for item in filtered]

        result = GameSearchResponse(
            query=query.strip(),
            limit=limit,
            offset=offset,
            has_more=has_more,
            items=items,
        )
        self._search_cache.set(cache_key, result)
        return result

    async def get_game_detail(self, igdb_id: int) -> GameDetail:
        if igdb_id <= 0:
            raise IGDBError(422, "Game ID must be a positive integer.")

        cached = self._detail_cache.get(igdb_id)
        if cached is not None:
            return cached

        apicalypse = f"fields {_GAME_FIELDS}; where id = {igdb_id}; limit 1;"
        raw_items = await self._post_igdb(apicalypse)
        if not raw_items or not isinstance(raw_items[0], dict):
            raise IGDBError(404, f"Game with ID {igdb_id} was not found.")

        detail = _to_game_detail(raw_items[0])
        self._detail_cache.set(igdb_id, detail)
        return detail

    async def get_showcase_games(self) -> list[GameSummary]:
        """Fetch curated iconic IGDB games in one batched, long-cached request for public showcase."""
        cached = self._showcase_cache.get("showcase")
        if cached is not None:
            return cached

        id_list = ",".join(str(gid) for gid in _SHOWCASE_IGDB_IDS)
        apicalypse = (
            f"fields {_GAME_FIELDS}; "
            f"where id = ({id_list}); "
            f"limit {len(_SHOWCASE_IGDB_IDS)};"
        )
        raw_items = await self._post_igdb(apicalypse)
        by_id = {
            int(item["id"]): _to_game_summary(item)
            for item in raw_items
            if isinstance(item, dict) and "id" in item
        }
        ordered = [by_id[gid] for gid in _SHOWCASE_IGDB_IDS if gid in by_id]
        self._showcase_cache.set("showcase", ordered)
        return ordered
