"""Async Supabase ES256 JWKS JWT verification and FastAPI auth dependencies."""

import asyncio
from dataclasses import dataclass
import json
import time
from typing import Any

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import httpx
import jwt
from jwt import InvalidTokenError, PyJWK

from backend.config import Settings

_bearer_scheme = HTTPBearer(auto_error=False)
_MAX_CACHED_KEYS = 32
_ROTATION_REFRESH_COOLDOWN_SECONDS = 5.0


@dataclass(frozen=True)
class AuthenticatedUser:
    """Verified Supabase user identity extracted strictly from validated JWT claims."""

    user_id: str
    email: str | None = None
    session_id: str | None = None


class AuthError(Exception):
    """Structured authentication/configuration failure."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


class SupabaseJWTVerifier:
    """
    Non-blocking ES256 JWKS verifier with bounded TTL caching and key-rotation support.
    Never caches individual signing keys indefinitely and never logs raw JWTs.
    """

    def __init__(self, settings: Settings, http_client: httpx.AsyncClient | None = None) -> None:
        self._settings = settings
        self._owns_client = http_client is None
        self._http = http_client or httpx.AsyncClient(
            timeout=httpx.Timeout(settings.supabase_jwks_timeout_seconds)
        )
        self._lock = asyncio.Lock()
        self._keys_by_kid: dict[str, Any] = {}
        self._cache_expires_at: float = 0.0
        self._last_forced_refresh_at: float = 0.0

    @property
    def jwks_url(self) -> str:
        return f"{self._settings.supabase_url}/auth/v1/.well-known/jwks.json"

    @property
    def expected_issuer(self) -> str:
        return f"{self._settings.supabase_url}/auth/v1"

    async def close(self) -> None:
        if self._owns_client:
            await self._http.aclose()

    async def _fetch_jwks(self, force: bool = False) -> dict[str, Any]:
        now = time.monotonic()
        if not force and self._keys_by_kid and now < self._cache_expires_at:
            return self._keys_by_kid

        async with self._lock:
            now = time.monotonic()
            if not force and self._keys_by_kid and now < self._cache_expires_at:
                return self._keys_by_kid

            if force and (now - self._last_forced_refresh_at) < _ROTATION_REFRESH_COOLDOWN_SECONDS:
                return self._keys_by_kid

            try:
                response = await self._http.get(self.jwks_url)
                response.raise_for_status()
                payload = response.json()
            except (httpx.HTTPError, ValueError) as exc:
                raise AuthError(
                    status.HTTP_503_SERVICE_UNAVAILABLE,
                    "Unable to retrieve authentication signing keys.",
                ) from exc

            raw_keys = payload.get("keys")
            if not isinstance(raw_keys, list) or not raw_keys:
                raise AuthError(
                    status.HTTP_503_SERVICE_UNAVAILABLE,
                    "Authentication JWKS payload contained no signing keys.",
                )

            parsed: dict[str, Any] = {}
            for jwk_dict in raw_keys[:_MAX_CACHED_KEYS]:
                if not isinstance(jwk_dict, dict):
                    continue
                kid = jwk_dict.get("kid")
                if not isinstance(kid, str) or not kid:
                    continue
                try:
                    parsed[kid] = PyJWK.from_dict(jwk_dict).key
                except Exception:
                    continue

            if not parsed:
                raise AuthError(
                    status.HTTP_503_SERVICE_UNAVAILABLE,
                    "No usable ES256 signing keys found in JWKS.",
                )

            self._keys_by_kid = parsed
            self._cache_expires_at = time.monotonic() + self._settings.supabase_jwks_cache_ttl_seconds
            if force:
                self._last_forced_refresh_at = time.monotonic()

            return self._keys_by_kid

    async def verify_token(self, token: str) -> AuthenticatedUser:
        """Verify an ES256 Supabase access token against JWKS and strict claim rules."""
        if not self._settings.supabase_url:
            raise AuthError(
                status.HTTP_503_SERVICE_UNAVAILABLE,
                "Supabase authentication is not configured on the backend.",
            )

        try:
            header = jwt.get_unverified_header(token)
        except InvalidTokenError as exc:
            raise AuthError(status.HTTP_401_UNAUTHORIZED, "Invalid authentication token.") from exc

        if header.get("alg") != "ES256":
            raise AuthError(status.HTTP_401_UNAUTHORIZED, "Unsupported token signing algorithm.")

        kid = header.get("kid")
        if not isinstance(kid, str) or not kid:
            raise AuthError(status.HTTP_401_UNAUTHORIZED, "Missing token key identifier.")

        keys = await self._fetch_jwks(force=False)
        signing_key = keys.get(kid)

        # Handle key rotation: refresh JWKS once if kid is not yet in the bounded cache
        if signing_key is None:
            keys = await self._fetch_jwks(force=True)
            signing_key = keys.get(kid)

        if signing_key is None:
            raise AuthError(status.HTTP_401_UNAUTHORIZED, "Unknown token signing key.")

        try:
            claims = jwt.decode(
                token,
                key=signing_key,
                algorithms=["ES256"],
                audience=self._settings.supabase_jwt_audience,
                issuer=self.expected_issuer,
                options={
                    "require": ["exp", "iss", "aud", "sub"],
                    "verify_signature": True,
                    "verify_exp": True,
                    "verify_iss": True,
                    "verify_aud": True,
                },
            )
        except InvalidTokenError as exc:
            raise AuthError(status.HTTP_401_UNAUTHORIZED, "Invalid or expired authentication token.") from exc

        sub = claims.get("sub")
        role = claims.get("role")
        if not isinstance(sub, str) or not sub.strip() or role != "authenticated":
            raise AuthError(status.HTTP_401_UNAUTHORIZED, "Invalid authenticated user claims.")

        email = claims.get("email") if isinstance(claims.get("email"), str) else None
        session_id = claims.get("session_id") if isinstance(claims.get("session_id"), str) else None

        return AuthenticatedUser(
            user_id=sub.strip(),
            email=email,
            session_id=session_id,
        )


def get_jwt_verifier(request: Request) -> SupabaseJWTVerifier:
    """Resolve the application-scoped SupabaseJWTVerifier."""
    return request.app.state.jwt_verifier


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    verifier: SupabaseJWTVerifier = Depends(get_jwt_verifier),
) -> AuthenticatedUser:
    """FastAPI dependency enforcing valid Supabase ES256 Bearer authentication."""
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials are required.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        return await verifier.verify_token(credentials.credentials)
    except AuthError as exc:
        headers = {"WWW-Authenticate": "Bearer"} if exc.status_code == 401 else None
        raise HTTPException(status_code=exc.status_code, detail=exc.detail, headers=headers) from exc
