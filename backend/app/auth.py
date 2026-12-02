"""Optional Firebase Admin token verification (v2.0.0).

This module is deliberately inert unless the server operator sets
FIREBASE_SERVICE_ACCOUNT_JSON (a JSON string, or a path to a service-account
JSON file) AND installs firebase-admin (see backend/requirements-optional.txt
— it is NOT in the runtime requirements.txt).

- If the env var is absent: `admin_available()` is False and the
  /auth/verify endpoint returns 501 with a clear message. Nothing is
  faked: no token is ever "verified" without real Admin SDK credentials.
- If the env var is set but firebase-admin is not installed: 501 with an
  install hint.
- If both are present: the ID token is verified with the real Admin SDK
  and the decoded uid/email are returned.

NEVER commit a service-account JSON file. Add it to .gitignore
(service-account*.json is already ignored) and pass it via env only.
"""
from __future__ import annotations

import json
import os
from pathlib import Path

_CONFIGURED: bool | None = None
_ERROR: str | None = None


def admin_available() -> bool:
    """True only if a service-account config is present AND verifiable."""
    global _CONFIGURED, _ERROR
    if _CONFIGURED is not None:
        return _CONFIGURED
    raw = os.environ.get("FIREBASE_SERVICE_ACCOUNT_JSON", "").strip()
    if not raw:
        _CONFIGURED, _ERROR = False, "FIREBASE_SERVICE_ACCOUNT_JSON is not set"
        return False
    try:
        import firebase_admin  # noqa: F401
    except ImportError:
        _CONFIGURED, _ERROR = (
            False,
            "firebase-admin is not installed "
            "(pip install -r backend/requirements-optional.txt)",
        )
        return False
    _CONFIGURED, _ERROR = True, None
    return True


def admin_status() -> dict:
    available = admin_available()
    return {"available": available,
            **({} if available else {"reason": _ERROR or "not configured"})}


def verify_id_token(id_token: str) -> dict:
    """Verify a Firebase ID token with the Admin SDK. Raises on failure.

    Raises RuntimeError when Admin is not configured (caller maps to 501)
    and ValueError when the token is invalid/expired (caller maps to 401).
    """
    if not admin_available():
        raise RuntimeError(admin_status().get("reason") or "Firebase Admin not configured")
    import firebase_admin
    from firebase_admin import auth as fb_auth
    from firebase_admin import credentials

    if not firebase_admin._apps:
        raw = os.environ["FIREBASE_SERVICE_ACCOUNT_JSON"].strip()
        if raw.startswith("{"):
            cred = credentials.Certificate(json.loads(raw))
        else:
            p = Path(raw).expanduser()
            if not p.exists():
                raise RuntimeError(f"service-account file not found: {raw}")
            cred = credentials.Certificate(str(p))
        firebase_admin.initialize_app(cred)
    try:
        decoded = fb_auth.verify_id_token(id_token)
    except Exception as e:
        raise ValueError(f"invalid Firebase ID token: {e}") from e
    return {"uid": decoded.get("uid"), "email": decoded.get("email"),
            "email_verified": bool(decoded.get("email_verified"))}
