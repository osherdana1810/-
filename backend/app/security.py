"""Signed session tokens. Stdlib only: a token is `<payload>.<hmac>` where payload is
base64url of `<user_id>:<expires_unix>`. No Streamlit or FastAPI imports."""
from __future__ import annotations

import base64
import hashlib
import hmac
import time

TOKEN_TTL_SECONDS = 7 * 24 * 3600


def _sign(payload: str, secret: str) -> str:
    return hmac.new(secret.encode("utf-8"), payload.encode("ascii"), hashlib.sha256).hexdigest()


def make_token(user_id: int, secret: str, now: float | None = None) -> str:
    expires = int((now if now is not None else time.time()) + TOKEN_TTL_SECONDS)
    raw = f"{user_id}:{expires}".encode("ascii")
    payload = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    return f"{payload}.{_sign(payload, secret)}"


def read_token(token: str, secret: str, now: float | None = None) -> int | None:
    """Return the user id if the token is valid and not expired, otherwise None."""
    try:
        payload, signature = token.split(".", 1)
    except (AttributeError, ValueError):
        return None
    if not hmac.compare_digest(_sign(payload, secret), signature):
        return None
    try:
        padded = payload + "=" * (-len(payload) % 4)
        user_id_text, expires_text = base64.urlsafe_b64decode(padded).decode("ascii").split(":")
        user_id, expires = int(user_id_text), int(expires_text)
    except (ValueError, UnicodeDecodeError):
        return None
    if expires < (now if now is not None else time.time()):
        return None
    return user_id
