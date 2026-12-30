"""Tests for IGDB OAuth, Apicalypse escaping, caching, rate limiting, and routes."""

import logging

from fastapi.testclient import TestClient
import httpx

from backend.auth import AuthenticatedUser, get_current_user
from backend.config import Settings
from backend.main import create_app
from backend.services.igdb import BoundedTTLCache, IGDBService, sanitize_apicalypse_search


def _create_authed_app(**kwargs):
    application = create_app(**kwargs)
    application.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
        user_id="test-user"
    )
    return application


def _make_settings(client_id: str = "test_client_id", client_secret: str = "test_secret") -> Settings:
    return Settings(
        app_name="Checkpoint AI Test",
        app_env="test",
        cors_origins=["http://localhost:5173"],
        twitch_client_id=client_id,
        twitch_client_secret=client_secret,
        igdb_search_cache_ttl_seconds=300,
        igdb_detail_cache_ttl_seconds=1800,
        igdb_timeout_seconds=5.0,
    )


def test_sanitize_apicalypse_search_escapes_quotes_and_backslashes() -> None:
    escaped = sanitize_apicalypse_search('  The "Witcher" \\ 3\n\t ')
    assert escaped == 'The \\"Witcher\\" \\\\ 3'


def test_bounded_ttl_cache_evicts_oldest() -> None:
    cache = BoundedTTLCache(max_size=2, ttl_seconds=60)
    cache.set("a", 1)
    cache.set("b", 2)
    assert cache.get("a") == 1  # "a" becomes most-recently-used
    cache.set("c", 3)  # should evict "b"
    assert cache.get("b") is None
    assert cache.get("a") == 1
    assert cache.get("c") == 3


def test_missing_credentials_returns_503() -> None:
    settings = _make_settings(client_id="", client_secret="")
    app = _create_authed_app(settings=settings)
    with TestClient(app) as client:
        resp = client.get("/api/games/search?q=zelda")
        assert resp.status_code == 503
        assert "TWITCH_CLIENT_ID" in resp.json()["detail"]


def test_search_and_detail_with_token_caching_and_no_spoiler_fields(caplog) -> None:
    calls = {"token": 0, "igdb": 0, "last_body": ""}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "id.twitch.tv":
            calls["token"] += 1
            return httpx.Response(200, json={"access_token": "tok_secret_123", "expires_in": 3600})

        if request.url.host == "api.igdb.com":
            calls["igdb"] += 1
            calls["last_body"] = request.content.decode("utf-8")
            if 'search "' in calls["last_body"]:
                return httpx.Response(
                    200,
                    json=[
                        {
                            "id": 1942,
                            "name": "The Witcher 3: Wild Hunt",
                            "slug": "the-witcher-3-wild-hunt",
                            "first_release_date": 1431993600,
                            "genres": [{"name": "Role-playing (RPG)"}],
                            "platforms": [{"name": "PC (Microsoft Windows)", "abbreviation": "PC"}],
                            "cover": {"image_id": "co1wyy"},
                            "url": "https://www.igdb.com/games/the-witcher-3-wild-hunt",
                        },
                        {
                            "id": 1943,
                            "name": "The Witcher 3: Hearts of Stone",
                        },
                    ],
                )
            return httpx.Response(
                200,
                json=[
                    {
                        "id": 1942,
                        "name": "The Witcher 3: Wild Hunt",
                        "summary": "A story-driven open world RPG.",
                        "storyline": "SPOILER_SHOULD_NOT_APPEAR",
                        "screenshots": [{"image_id": "sc_spoiler"}],
                        "first_release_date": 1431993600,
                        "genres": [{"name": "Role-playing (RPG)"}],
                        "platforms": [{"name": "PC (Microsoft Windows)", "abbreviation": "PC"}],
                        "cover": {"image_id": "co1wyy"},
                        "url": "https://www.igdb.com/games/the-witcher-3-wild-hunt",
                    }
                ],
            )
        return httpx.Response(404)

    settings = _make_settings()
    async_client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    service = IGDBService(settings=settings, http_client=async_client, min_request_interval=0.0)
    app = _create_authed_app(settings=settings, igdb_service=service)

    with caplog.at_level(logging.DEBUG):
        with TestClient(app) as client:
            # 1. Search with limit=1 (upstream returns 2 -> has_more=True)
            r1 = client.get("/api/games/search?q=Witcher&limit=1&offset=0")
            assert r1.status_code == 200
            data = r1.json()
            assert data["has_more"] is True
            assert len(data["items"]) == 1
            assert data["items"][0]["cover_url"] == "https://images.igdb.com/igdb/image/upload/t_cover_big/co1wyy.jpg"
            assert data["items"][0]["release_year"] == 2015

            # 2. Repeat identical search -> served from cache (no extra IGDB call)
            r2 = client.get("/api/games/search?q=witcher&limit=1&offset=0")
            assert r2.status_code == 200
            assert calls["igdb"] == 1

            # 3. Detail lookup -> reuses cached OAuth token, excludes storyline & screenshots
            d1 = client.get("/api/games/1942")
            assert d1.status_code == 200
            detail = d1.json()
            assert detail["name"] == "The Witcher 3: Wild Hunt"
            assert "storyline" not in detail
            assert "screenshots" not in detail
            assert calls["token"] == 1
            assert calls["igdb"] == 2

    # Ensure secrets/tokens never appear in logs
    assert "test_secret" not in caplog.text
    assert "tok_secret_123" not in caplog.text


def test_401_triggers_token_refresh_and_retry() -> None:
    state = {"token_calls": 0, "igdb_calls": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "id.twitch.tv":
            state["token_calls"] += 1
            return httpx.Response(
                200,
                json={"access_token": f"token_{state['token_calls']}", "expires_in": 3600},
            )
        if request.url.host == "api.igdb.com":
            state["igdb_calls"] += 1
            if state["igdb_calls"] == 1:
                return httpx.Response(401, json={"message": "Unauthorized"})
            return httpx.Response(200, json=[{"id": 10, "name": "Hades"}])
        return httpx.Response(404)

    settings = _make_settings()
    async_client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    service = IGDBService(settings=settings, http_client=async_client, min_request_interval=0.0)
    app = _create_authed_app(settings=settings, igdb_service=service)

    with TestClient(app) as client:
        resp = client.get("/api/games/10")
        assert resp.status_code == 200
        assert resp.json()["name"] == "Hades"
        assert state["token_calls"] == 2
        assert state["igdb_calls"] == 2


def test_429_rate_limit_retries_and_returns_429_if_exhausted() -> None:
    state = {"igdb_calls": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "id.twitch.tv":
            return httpx.Response(200, json={"access_token": "tok", "expires_in": 3600})
        if request.url.host == "api.igdb.com":
            state["igdb_calls"] += 1
            return httpx.Response(429, json={"message": "Too Many Requests"})
        return httpx.Response(404)

    settings = _make_settings()
    async_client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    service = IGDBService(settings=settings, http_client=async_client, min_request_interval=0.0)
    app = _create_authed_app(settings=settings, igdb_service=service)

    with TestClient(app) as client:
        resp = client.get("/api/games/search?q=hollow")
        assert resp.status_code == 429
        assert state["igdb_calls"] == 2


def test_search_excludes_patches_and_prioritizes_main_games() -> None:
    captured = {"body": ""}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "id.twitch.tv":
            return httpx.Response(200, json={"access_token": "tok", "expires_in": 3600})
        if request.url.host == "api.igdb.com":
            captured["body"] = request.content.decode("utf-8")
            return httpx.Response(
                200,
                json=[
                    {"id": 1, "name": "Game DLC", "game_type": 1},
                    {"id": 2, "name": "Game Patch 1.2", "game_type": 14},
                    {"id": 3, "name": "Main Game", "game_type": 0},
                ],
            )
        return httpx.Response(404)

    settings = _make_settings()
    async_client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    service = IGDBService(settings=settings, http_client=async_client, min_request_interval=0.0)
    app = _create_authed_app(settings=settings, igdb_service=service)

    with TestClient(app) as client:
        resp = client.get("/api/games/search?q=game")
        assert resp.status_code == 200
        assert "where (game_type != 14 | game_type = null);" in captured["body"]
        assert "game_type" in captured["body"]
        names = [item["name"] for item in resp.json()["items"]]
        assert names == ["Main Game", "Game DLC"]


def test_search_handles_missing_and_null_category_with_game_type() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "id.twitch.tv":
            return httpx.Response(200, json={"access_token": "tok", "expires_in": 3600})
        if request.url.host == "api.igdb.com":
            return httpx.Response(
                200,
                json=[
                    {"id": 101, "name": "Unclassified Entry", "category": None, "game_type": None},
                    {"id": 102, "name": "Hades", "game_type": 0},
                    {"id": 103, "name": "Hades Update", "category": None, "game_type": 14},
                ],
            )
        return httpx.Response(404)

    settings = _make_settings()
    async_client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    service = IGDBService(settings=settings, http_client=async_client, min_request_interval=0.0)
    app = _create_authed_app(settings=settings, igdb_service=service)

    with TestClient(app) as client:
        resp = client.get("/api/games/search?q=hades")
        assert resp.status_code == 200
        names = [item["name"] for item in resp.json()["items"]]
        assert names == ["Hades", "Unclassified Entry"]


def test_showcase_endpoint_selects_landscape_artwork_and_caches() -> None:
    calls = {"igdb": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "id.twitch.tv":
            return httpx.Response(200, json={"access_token": "tok", "expires_in": 3600})
        if request.url.host == "api.igdb.com":
            calls["igdb"] += 1
            return httpx.Response(
                200,
                json=[
                    {
                        "id": 119133,
                        "name": "Elden Ring",
                        "cover": {"image_id": "co4jni"},
                        "artworks": [
                            {"image_id": "ar_tall", "width": 800, "height": 1200},
                            {"image_id": "ar_wide", "width": 1920, "height": 1080},
                        ],
                    },
                    {
                        "id": 7331,
                        "name": "Uncharted 4: A Thief's End",
                        "cover": {"image_id": "co1r7h"},
                        "artworks": [{"image_id": "ar_wide2", "width": 1600, "height": 900}],
                    },
                ],
            )
        return httpx.Response(404)

    settings = _make_settings()
    async_client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    service = IGDBService(settings=settings, http_client=async_client, min_request_interval=0.0)
    app = create_app(settings=settings, igdb_service=service)

    with TestClient(app) as client:
        r1 = client.get("/api/games/showcase")
        assert r1.status_code == 200
        items = r1.json()
        assert [g["id"] for g in items] == [7331, 119133]
        assert items[0]["artwork_url"] == "https://images.igdb.com/igdb/image/upload/t_1080p/ar_wide2.jpg"
        assert items[1]["artwork_url"] == "https://images.igdb.com/igdb/image/upload/t_1080p/ar_wide.jpg"

        r2 = client.get("/api/games/showcase")
        assert r2.status_code == 200
        assert calls["igdb"] == 1

