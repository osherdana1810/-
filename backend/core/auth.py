"""Email and password accounts. No Streamlit imports.

Passwords are stored as PBKDF2-SHA256 hashes with a random salt. Plain passwords are never
stored or logged.
"""
from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from typing import Any

from core import db

ITERATIONS = 390_000
MIN_PASSWORD_LENGTH = 8
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class AuthError(ValueError):
    """Raised with a Hebrew message the UI can show directly."""


def normalize_email(email: str) -> str:
    return (email or "").strip().lower()


def validate_email(email: str) -> str:
    cleaned = normalize_email(email)
    if not _EMAIL_RE.match(cleaned):
        raise AuthError("כתובת האימייל אינה תקינה.")
    return cleaned


def validate_password(password: str) -> None:
    if len(password or "") < MIN_PASSWORD_LENGTH:
        raise AuthError(f"הסיסמה חייבת להכיל לפחות {MIN_PASSWORD_LENGTH} תווים.")


def hash_password(password: str, iterations: int = ITERATIONS) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return f"pbkdf2_sha256${iterations}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algorithm, iterations, salt_hex, digest_hex = stored.split("$")
    except ValueError:
        return False
    if algorithm != "pbkdf2_sha256":
        return False
    candidate = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), int(iterations)
    )
    return hmac.compare_digest(candidate.hex(), digest_hex)


def register(conn: Any, email: str, password: str) -> int:
    clean = validate_email(email)
    validate_password(password)
    if db.get_user_by_email(conn, clean):
        raise AuthError("כבר קיים חשבון עם כתובת האימייל הזו.")
    return db.create_user(conn, clean, hash_password(password))


def authenticate(conn: Any, email: str, password: str) -> dict | None:
    """Return the user row when email and password match, otherwise None.

    The same message is used for unknown email and wrong password, so the form does not
    reveal which accounts exist.
    """
    user = db.get_user_by_email(conn, normalize_email(email))
    if user is None or not verify_password(password or "", user["password_hash"]):
        return None
    return user
