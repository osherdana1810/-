"""Storage for products, documents, AI extractions, usage events and settings.

Uses Neon Postgres when a database URL is given, otherwise a local SQLite file.
The Postgres driver (pg8000) is pure Python and runs on the server side only.
"""
from __future__ import annotations

import re
import sqlite3
import ssl
from datetime import date, datetime
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urlparse

SCHEMA_SQLITE = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    brand TEXT,
    model TEXT,
    store TEXT,
    price REAL,
    currency TEXT DEFAULT 'ILS',
    purchase_date TEXT,
    warranty_months INTEGER,
    room TEXT,
    support_phone TEXT,
    notes TEXT,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    file_path TEXT NOT NULL,
    sha256 TEXT NOT NULL,
    uploaded_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS extractions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,
    raw_json TEXT NOT NULL,
    confirmed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    product_id INTEGER,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"""

# Columns added after the first release. Existing databases get them on connect.
_ADDED_COLUMNS = (("products", "user_id", "INTEGER"),)

# Same tables for Postgres: only the auto-increment column differs.
SCHEMA_POSTGRES = SCHEMA_SQLITE.replace(
    "INTEGER PRIMARY KEY AUTOINCREMENT", "BIGSERIAL PRIMARY KEY"
)

PRODUCT_FIELDS = (
    "name", "brand", "model", "store", "price", "currency",
    "purchase_date", "warranty_months", "room", "support_phone", "notes",
)

# Tables whose INSERT needs the new id back (Postgres has no lastrowid).
_ID_TABLES = ("products", "documents", "extractions", "events", "users")


def pg_sql(sql: str) -> tuple[str, bool]:
    """Translate our SQLite-style SQL for Postgres. Returns (sql, wants_id).

    '?' placeholders become '%s'. INSERTs into tables with an id get RETURNING id.
    """
    text = sql.replace("?", "%s")
    match = re.match(r"\s*INSERT INTO (\w+)", text, re.IGNORECASE)
    wants_id = bool(
        match and match.group(1).lower() in _ID_TABLES and "RETURNING" not in text.upper()
    )
    if wants_id:
        text += " RETURNING id"
    return text, wants_id


class _PgCursor:
    """Result of a query, shaped like the parts of sqlite3.Cursor that this app uses."""

    def __init__(self, rows: list[dict], lastrowid: int | None = None) -> None:
        self._rows = rows
        self.lastrowid = lastrowid

    def fetchone(self) -> dict | None:
        return self._rows[0] if self._rows else None

    def fetchall(self) -> list[dict]:
        return list(self._rows)


class PgConnection:
    """Thin wrapper over a pg8000 connection with the sqlite3-style methods this app uses."""

    def __init__(self, raw: Any) -> None:
        self._raw = raw

    def execute(self, sql: str, params: Any = ()) -> _PgCursor:
        text, wants_id = pg_sql(sql)
        cur = self._raw.cursor()
        try:
            cur.execute(text, tuple(params))
            if cur.description:
                names = [d[0] for d in cur.description]
                rows = [dict(zip(names, r)) for r in cur.fetchall()]
            else:
                rows = []
        finally:
            cur.close()
        lastrowid = rows[0]["id"] if wants_id and rows else None
        return _PgCursor(rows, lastrowid)

    def executescript(self, script: str) -> None:
        for statement in script.split(";"):
            if statement.strip():
                self.execute(statement)

    def commit(self) -> None:
        self._raw.commit()

    def rollback(self) -> None:
        self._raw.rollback()

    def close(self) -> None:
        self._raw.close()


def _pg_raw(database_url: str) -> Any:
    """Open a pg8000 connection from a postgresql:// URL. Requires TLS unless sslmode=disable."""
    import pg8000.dbapi

    parts = urlparse(database_url)
    query = {k: v[0] for k, v in parse_qs(parts.query).items()}
    ssl_context = None if query.get("sslmode") == "disable" else ssl.create_default_context()
    return pg8000.dbapi.connect(
        user=unquote(parts.username or ""),
        password=unquote(parts.password or ""),
        host=parts.hostname,
        port=parts.port or 5432,
        database=parts.path.lstrip("/"),
        ssl_context=ssl_context,
        timeout=20,
    )


def _ensure_columns(conn: Any, database_url: str | None) -> None:
    """Add columns missing from an older database. Never drops or rewrites data."""
    for table, column, column_type in _ADDED_COLUMNS:
        if database_url:
            conn.execute(
                f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {column} {column_type}"
            )
        else:
            existing = {r["name"] for r in conn.execute(f"PRAGMA table_info({table})").fetchall()}
            if column not in existing:
                conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {column_type}")
    conn.commit()


def connect(path: str | Path, database_url: str | None = None) -> Any:
    """Return a connection. Neon Postgres if database_url is set, else SQLite at path."""
    if database_url:
        conn = PgConnection(_pg_raw(database_url))
        conn.executescript(SCHEMA_POSTGRES)  # CREATE TABLE IF NOT EXISTS: keeps existing data
        conn.commit()
        _ensure_columns(conn, database_url)
        return conn

    Path(path).parent.mkdir(parents=True, exist_ok=True)
    # FastAPI runs sync dependencies in a thread pool, so the connection may be used from another thread.
    conn = sqlite3.connect(str(path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.executescript(SCHEMA_SQLITE)
    _ensure_columns(conn, None)
    return conn


def _now() -> str:
    return datetime.now().isoformat(timespec="seconds")


def _clean(fields: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key in PRODUCT_FIELDS:
        if key not in fields:
            continue
        value = fields[key]
        if isinstance(value, date):
            value = value.isoformat()
        if isinstance(value, str):
            value = value.strip() or None
        out[key] = value
    return out


def add_product(conn: Any, user_id: int | None = None, *, commit: bool = True, **fields: Any) -> int:
    data = _clean(fields)
    if not data.get("name"):
        raise ValueError("product name is required")
    data.setdefault("currency", "ILS")
    data["user_id"] = user_id
    data["created_at"] = _now()
    cols = ", ".join(data)
    marks = ", ".join("?" for _ in data)
    cur = conn.execute(f"INSERT INTO products ({cols}) VALUES ({marks})", list(data.values()))
    log_event(conn, "product_added", cur.lastrowid, commit=commit)
    return int(cur.lastrowid)


def update_product(conn: Any, product_id: int, **fields: Any) -> None:
    data = _clean(fields)
    if not data:
        return
    sets = ", ".join(f"{k} = ?" for k in data)
    conn.execute(f"UPDATE products SET {sets} WHERE id = ?", [*data.values(), product_id])
    conn.commit()


def get_product(conn: Any, product_id: int, user_id: int | None = None) -> dict | None:
    """Return the product. With user_id, only the owner's product is returned."""
    if user_id is None:
        row = conn.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
    else:
        row = conn.execute(
            "SELECT * FROM products WHERE id = ? AND user_id = ?", (product_id, user_id)
        ).fetchone()
    return dict(row) if row else None


def list_products(conn: Any, room: str | None = None, user_id: int | None = None) -> list[dict]:
    clauses, params = [], []
    if room:
        clauses.append("room = ?")
        params.append(room)
    if user_id is not None:
        clauses.append("user_id = ?")
        params.append(user_id)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = conn.execute(f"SELECT * FROM products {where} ORDER BY name", params)
    return [dict(r) for r in rows.fetchall()]


def list_rooms(conn: Any, user_id: int | None = None) -> list[str]:
    owner = "" if user_id is None else " AND user_id = ?"
    params: tuple = () if user_id is None else (user_id,)
    rows = conn.execute(
        "SELECT DISTINCT room FROM products WHERE room IS NOT NULL AND room != ''"
        f"{owner} ORDER BY room",
        params,
    )
    return [r["room"] for r in rows.fetchall()]


def delete_product(conn: Any, product_id: int) -> None:
    conn.execute("DELETE FROM products WHERE id = ?", (product_id,))
    conn.commit()


def add_document(conn: Any, product_id: int, kind: str, file_path: str, sha256: str, *, commit: bool = True) -> int:
    cur = conn.execute(
        "INSERT INTO documents (product_id, kind, file_path, sha256, uploaded_at) "
        "VALUES (?, ?, ?, ?, ?)",
        (product_id, kind, file_path, sha256, _now()),
    )
    if commit:
        conn.commit()
    return int(cur.lastrowid)


def get_document(conn: Any, document_id: int) -> dict | None:
    row = conn.execute("SELECT * FROM documents WHERE id = ?", (document_id,)).fetchone()
    return dict(row) if row else None


def delete_document(conn: Any, document_id: int) -> None:
    conn.execute("DELETE FROM documents WHERE id = ?", (document_id,))
    conn.commit()


def list_documents(conn: Any, product_id: int) -> list[dict]:
    rows = conn.execute(
        "SELECT * FROM documents WHERE product_id = ? ORDER BY uploaded_at", (product_id,)
    )
    return [dict(r) for r in rows.fetchall()]


def add_extraction(conn: Any, document_id: int | None, raw_json: str) -> int:
    cur = conn.execute(
        "INSERT INTO extractions (document_id, raw_json, created_at) VALUES (?, ?, ?)",
        (document_id, raw_json, _now()),
    )
    conn.commit()
    return int(cur.lastrowid)


def log_event(conn: Any, kind: str, product_id: int | None = None, *, commit: bool = True) -> None:
    conn.execute(
        "INSERT INTO events (kind, product_id, created_at) VALUES (?, ?, ?)",
        (kind, product_id, _now()),
    )
    if commit:
        conn.commit()


def count_events(conn: Any, kind: str) -> int:
    row = conn.execute("SELECT COUNT(*) AS n FROM events WHERE kind = ?", (kind,)).fetchone()
    return int(row["n"])


def get_setting(conn: Any, key: str, default: str | None = None) -> str | None:
    row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
    return row["value"] if row else default


def set_setting(conn: Any, key: str, value: str) -> None:
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?, ?) "
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (key, value),
    )
    conn.commit()


def create_user(conn: Any, email: str, password_hash: str) -> int:
    cur = conn.execute(
        "INSERT INTO users (email, password_hash, created_at) VALUES (?, ?, ?)",
        (email, password_hash, _now()),
    )
    conn.commit()
    return int(cur.lastrowid)


def get_user_by_email(conn: Any, email: str) -> dict | None:
    row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    return dict(row) if row else None


def count_users(conn: Any) -> int:
    row = conn.execute("SELECT COUNT(*) AS n FROM users").fetchone()
    return int(row["n"])


def delete_all(conn: Any) -> None:
    """Remove every row. Uploaded files are removed separately by storage.delete_all_files."""
    conn.executescript(
        "DELETE FROM extractions; DELETE FROM documents; DELETE FROM products; DELETE FROM events;"
    )
    conn.commit()
