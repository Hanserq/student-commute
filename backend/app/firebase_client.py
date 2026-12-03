"""Firebase Admin SDK initialization from environment variables or local key file."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
import firebase_admin
from firebase_admin import credentials


def load_local_env() -> None:
    """Load .env files locally without overriding Vercel/system env vars."""
    backend_dir = Path(__file__).resolve().parent.parent
    repo_root = backend_dir.parent
    load_dotenv(backend_dir / ".env", override=False)
    load_dotenv(repo_root / ".env", override=False)


load_local_env()


def is_firebase_configured() -> bool:
    """Return True if Firebase service-account credentials are available in env."""
    return bool(
        os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON")
        or os.getenv("FIREBASE_SERVICE_ACCOUNT_PATH")
        or os.getenv("GOOGLE_APPLICATION_CREDENTIALS")
    )


def get_firebase_app() -> firebase_admin.App | None:
    """Return initialized Firebase Admin App, or None when credentials are not set."""
    if firebase_admin._apps:
        return firebase_admin.get_app()

    raw_json = os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON")
    key_path = os.getenv("FIREBASE_SERVICE_ACCOUNT_PATH") or os.getenv(
        "GOOGLE_APPLICATION_CREDENTIALS"
    )
    project_id = os.getenv("FIREBASE_PROJECT_ID")

    cred: credentials.Base | None = None
    if raw_json:
        info: dict[str, Any] = json.loads(raw_json)
        cred = credentials.Certificate(info)
    elif key_path:
        cred = credentials.Certificate(key_path)
    else:
        return None

    options = {"projectId": project_id} if project_id else None
    return firebase_admin.initialize_app(cred, options=options)
