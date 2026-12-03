"""Firebase Google Sign-In ID token verification and FastAPI auth dependencies."""

from __future__ import annotations

import os
from typing import Any

from fastapi import Depends, Header, HTTPException, status
from firebase_admin import auth as firebase_auth

from app.firebase_client import get_firebase_app
from app.models import AuthenticatedUser


def require_auth_enabled() -> bool:
    """Whether write endpoints enforce Firebase Google Auth (REQUIRE_AUTH=true)."""
    return os.getenv("REQUIRE_AUTH", "false").strip().lower() in {"1", "true", "yes"}


def verify_google_id_token(id_token: str) -> AuthenticatedUser:
    """Verify a Firebase ID token and extract Google account claims."""
    app = get_firebase_app()
    if app is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Firebase Auth is not configured on this server.",
        )
    try:
        decoded: dict[str, Any] = firebase_auth.verify_id_token(id_token, app=app)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid or expired Firebase ID token: {exc}",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    firebase_info = decoded.get("firebase", {})
    provider = firebase_info.get("sign_in_provider", "google.com")
    return AuthenticatedUser(
        uid=decoded["uid"],
        email=decoded.get("email"),
        name=decoded.get("name"),
        picture=decoded.get("picture"),
        provider=provider,
    )


def get_optional_user(
    authorization: str | None = Header(default=None),
) -> AuthenticatedUser | None:
    """Extract and verify Bearer token if supplied; otherwise return None."""
    if not authorization:
        return None
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authorization header must use 'Bearer <firebase_id_token>'.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return verify_google_id_token(token.strip())


def get_required_user(
    user: AuthenticatedUser | None = Depends(get_optional_user),
) -> AuthenticatedUser:
    """Strictly require a valid Firebase Google ID token."""
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Authorization Bearer token (Google Sign-In required).",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def get_write_user(
    user: AuthenticatedUser | None = Depends(get_optional_user),
) -> AuthenticatedUser | None:
    """Enforce Google Sign-In on write endpoints when REQUIRE_AUTH=true."""
    if require_auth_enabled() and user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google Sign-In is required (set Authorization: Bearer <token>).",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user
