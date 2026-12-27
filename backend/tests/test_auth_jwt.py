"""Tests for Supabase ES256 JWKS JWT verification, key rotation, catalog upsert, and user-scoped AI limits."""

import json
import time

from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
import httpx
import jwt

from backend.auth import AuthenticatedUser, SupabaseJWTVerifier, get_current_user
from backend.config import Settings
from backend.main import create_app
from backend.schemas.game import GameDetail, PlatformInfo
from backend.services.supabase_catalog import SupabaseCatalogService


def _generate_es256_keypair(kid: str):
    private_key = ec.generate_private_key(ec.SECP256R1())
    public_jwk = json.loads(jwt.algorithms.ECAlgorithm.to_jwk(private_key.public_key()))
    public_jwk["kid"] = kid
    public_jwk["alg"] = "ES256"
    public_jwk["use"] = "sig"
    return private_key, public_jwk


def _make_settings(**overrides) -> Settings:
    base = dict(
        app_name="Test API",
        app_env="test",
        cors_origins=["http://localhost:5173"],
        twitch_client_id="cid",
        twitch_client_secret="csecret",
        igdb_search_cache_ttl_seconds=60,
        igdb_detail_cache_ttl_seconds=60,
        igdb_timeout_seconds=5.0,
        openrouter_api_key="or-key",
        openrouter_model="openrouter/free",
        openrouter_max_rpm=2,
        supabase_url="https://example.supabase.co",
        supabase_jwt_audience="authenticated",
        supabase_jwks_cache_ttl_seconds=300,
        supabase_jwks_timeout_seconds=5.0,
        supabase_service_role_key="service-role-secret",
        catalog_max_rpm=2,
    )
    base.update(overrides)
    return Settings(**base)


def _sign_token(private_key, kid: str, **claims_override) -> str:
    now = int(time.time())
    claims = {
        "sub": "user-uuid-1",
        "aud": "authenticated",
        "iss": "https://example.supabase.co/auth/v1",
        "role": "authenticated",
        "email": "player@example.com",
        "session_id": "sess-1",
        "iat": now,
        "exp": now + 300,
    }
    claims.update(claims_override)
    return jwt.encode(claims, private_key, algorithm="ES256", headers={"kid": kid})


def test_es256_jwks_verification_rotation_and_rejections():
    priv1, jwk1 = _generate_es256_keypair("kid-1")
    priv2, jwk2 = _generate_es256_keypair("kid-2")
    jwks_state = {"keys": [jwk1], "fetches": 0, "fail": False}

    def handler(request: httpx.Request) -> httpx.Response:
        jwks_state["fetches"] += 1
        if jwks_state["fail"]:
            return httpx.Response(500, json={"error": "jwks down"})
        return httpx.Response(200, json={"keys": jwks_state["keys"]})

    settings = _make_settings()
    verifier = SupabaseJWTVerifier(
        settings, http_client=httpx.AsyncClient(transport=httpx.MockTransport(handler))
    )
    app = create_app(settings=settings, jwt_verifier=verifier)

    with TestClient(app) as client:
        # Missing token -> 401
        assert client.get("/api/games/search?q=hades").status_code == 401
        assert client.get("/api/companion/status").status_code == 401

        # Valid ES256 token -> 200 on companion/status
        valid_token = _sign_token(priv1, "kid-1")
        res = client.get("/api/companion/status", headers={"Authorization": f"Bearer {valid_token}"})
        assert res.status_code == 200
        assert jwks_state["fetches"] == 1

        # Expired token -> 401
        expired = _sign_token(priv1, "kid-1", exp=int(time.time()) - 60)
        assert (
            client.get("/api/companion/status", headers={"Authorization": f"Bearer {expired}"}).status_code
            == 401
        )

        # Wrong issuer -> 401
        bad_iss = _sign_token(priv1, "kid-1", iss="https://evil.example.com/auth/v1")
        assert (
            client.get("/api/companion/status", headers={"Authorization": f"Bearer {bad_iss}"}).status_code
            == 401
        )

        # Wrong audience -> 401
        bad_aud = _sign_token(priv1, "kid-1", aud="anon")
        assert (
            client.get("/api/companion/status", headers={"Authorization": f"Bearer {bad_aud}"}).status_code
            == 401
        )

        # Tampered token -> 401
        tampered = valid_token[:-4] + "aaaa"
        assert (
            client.get("/api/companion/status", headers={"Authorization": f"Bearer {tampered}"}).status_code
            == 401
        )

        # Non-ES256 (HS256) -> 401
        hs_token = jwt.encode(
            {
                "sub": "user-uuid-1",
                "aud": "authenticated",
                "iss": "https://example.supabase.co/auth/v1",
                "role": "authenticated",
                "exp": int(time.time()) + 300,
            },
            "some-secret-key-at-least-32-bytes-long",
            algorithm="HS256",
            headers={"kid": "kid-1"},
        )
        assert (
            client.get("/api/companion/status", headers={"Authorization": f"Bearer {hs_token}"}).status_code
            == 401
        )

        # Key rotation: rotate JWKS to include kid-2 and verify refresh succeeds
        jwks_state["keys"] = [jwk1, jwk2]
        rotated_token = _sign_token(priv2, "kid-2")
        res_rot = client.get(
            "/api/companion/status", headers={"Authorization": f"Bearer {rotated_token}"}
        )
        assert res_rot.status_code == 200
        assert jwks_state["fetches"] == 2

        # JWKS unavailable on uncached kid -> 503 fail closed
        jwks_state["fail"] = True
        unknown_kid_token = _sign_token(priv2, "kid-999")
        # Wait cooldown isn't needed if we test a fresh verifier with failing JWKS
        failing_verifier = SupabaseJWTVerifier(
            settings, http_client=httpx.AsyncClient(transport=httpx.MockTransport(handler))
        )
        app.state.jwt_verifier = failing_verifier
        assert (
            client.get(
                "/api/companion/status", headers={"Authorization": f"Bearer {unknown_kid_token}"}
            ).status_code
            == 503
        )


def test_catalog_upsert_fetches_igdb_metadata_and_enforces_rate_limit():
    class StubIGDB:
        async def get_game_detail(self, igdb_id: int) -> GameDetail:
            return GameDetail(
                id=igdb_id,
                name="Hades",
                slug="hades",
                release_date="2020-09-17",
                release_year=2020,
                genres=["Action", "Indie"],
                platforms=[PlatformInfo(name="PC", abbreviation="PC")],
                cover_url="https://images.igdb.com/hades.jpg",
                cover_url_2x="https://images.igdb.com/hades2x.jpg",
                igdb_url="https://www.igdb.com/games/hades",
                summary="Canonical IGDB summary",
            )

        async def close(self):
            pass

    captured = []

    def supabase_handler(request: httpx.Request) -> httpx.Response:
        captured.append(
            {
                "url": str(request.url),
                "auth": request.headers.get("authorization"),
                "body": json.loads(request.content.decode("utf-8")),
            }
        )
        return httpx.Response(201)

    settings = _make_settings(catalog_max_rpm=2)
    catalog_service = SupabaseCatalogService(
        settings, http_client=httpx.AsyncClient(transport=httpx.MockTransport(supabase_handler))
    )
    app = create_app(settings=settings, igdb_service=StubIGDB(), catalog_service=catalog_service)
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(user_id="user-a")

    with TestClient(app) as client:
        r1 = client.post("/api/games/113112/catalog", json={"name": "Ignored Client Override"})
        assert r1.status_code == 200
        assert r1.json()["name"] == "Hades"
        assert captured[0]["body"]["name"] == "Hades"
        assert captured[0]["body"]["igdb_id"] == 113112
        assert captured[0]["auth"] == "Bearer service-role-secret"

        # 2nd request succeeds, 3rd hits per-user rate limit (429)
        assert client.post("/api/games/113112/catalog").status_code == 200
        assert client.post("/api/games/113112/catalog").status_code == 429


def test_companion_rate_limits_are_scoped_per_authenticated_user():
    from backend.services.openrouter import OpenRouterService

    def or_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "model": "openrouter/free",
                "choices": [{"message": {"content": "Check the courtyard archway."}}],
                "usage": {"prompt_tokens": 100, "completion_tokens": 20, "total_tokens": 120},
            },
        )

    settings = _make_settings(openrouter_max_rpm=1)
    or_service = OpenRouterService(
        settings, http_client=httpx.AsyncClient(transport=httpx.MockTransport(or_handler))
    )
    app = create_app(settings=settings, openrouter_service=or_service)
    active_user = {"id": "user-a"}
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(user_id=active_user["id"])

    payload = {
        "game": {"id": 7331, "name": "Uncharted 4", "status": "playing"},
        "messages": [{"role": "user", "content": "Where am I?"}],
        "spoiler_mode": "strict",
        "hint_level": "nudge",
        "stream": False,
    }

    with TestClient(app) as client:
        assert client.post("/api/companion/chat", json=payload).status_code == 200
        # 2nd request for user-a hits per-user RPM limit (429)
        assert client.post("/api/companion/chat", json=payload).status_code == 429

        # user-b has an independent RPM bucket and succeeds (200)
        active_user["id"] = "user-b"
        assert client.post("/api/companion/chat", json=payload).status_code == 200
