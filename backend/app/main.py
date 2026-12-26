"""אחריותי - JSON API used by the React frontend. Business logic lives in core/."""
from __future__ import annotations

import json
import logging
import os
import secrets
from collections.abc import Iterator
from datetime import date
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field, ValidationError

BASE_DIR = Path(__file__).resolve().parent.parent
# Local development only: .env.local (Neon, written by `neon init` in the repo root), then backend/.env.
# Hosted environments set real environment variables, which take precedence.
load_dotenv(BASE_DIR.parent / ".env.local")
load_dotenv(BASE_DIR / ".env")

from core import accessibility, ai_assistant, ai_extract, auth, calendar_export, db, letters, reminders, storage  # noqa: E402
from core.warranty import STATUS_EXPIRED, STATUS_SOON  # noqa: E402
from app.security import make_token, read_token  # noqa: E402

log = logging.getLogger("warranty")

DATA_DIR = Path(os.environ.get("DATA_DIR", BASE_DIR / "data"))
SQLITE_PATH = DATA_DIR / "warranty.db"
DEFAULT_LEAD = int(os.environ.get("REMINDER_LEAD_DAYS", "30"))
FRONTEND_ORIGINS = [o.strip() for o in os.environ.get(
    "FRONTEND_ORIGINS", "http://localhost:5173"
).split(",") if o.strip()]

# Without a configured secret, tokens are signed with a random key: sessions end on restart.
_SECRET = os.environ.get("SECRET_KEY") or secrets.token_urlsafe(32)
if not os.environ.get("SECRET_KEY"):
    log.warning("SECRET_KEY is not set; sessions will reset when the server restarts.")

DISCLAIMER = ai_assistant.DISCLAIMER
DOCUMENT_KINDS = {"receipt", "warranty"}

app = FastAPI(title="אחריותי API", version="0.2.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=FRONTEND_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_conn() -> Iterator[Any]:
    conn = db.connect(SQLITE_PATH, os.environ.get("DATABASE_URL") or None)
    try:
        yield conn
    finally:
        conn.close()


def current_user(
    authorization: str | None = Header(default=None),
    conn: Any = Depends(get_conn),
) -> dict:
    token = (authorization or "").removeprefix("Bearer ").strip()
    user_id = read_token(token, _SECRET) if token else None
    if user_id is None:
        raise HTTPException(status_code=401, detail="נדרשת התחברות")
    user = conn.execute("SELECT id, email FROM users WHERE id = ?", (user_id,)).fetchone()
    if user is None:
        raise HTTPException(status_code=401, detail="נדרשת התחברות")
    return dict(user)


def _session_response(user: dict) -> dict:
    return {"token": make_token(user["id"], _SECRET), "user": {"id": user["id"], "email": user["email"]}}


def _owned_product(conn: Any, product_id: int, user: dict) -> dict:
    product = db.get_product(conn, product_id, user_id=user["id"])
    if product is None:
        # Same answer for "missing" and "belongs to someone else".
        raise HTTPException(status_code=404, detail="המוצר לא נמצא")
    return product


def _enriched(product: dict, lead: int) -> dict:
    item = reminders.enrich(product, date.today(), lead)
    end = item["end_date"]
    return {
        **{k: v for k, v in item.items() if k != "end_date"},
        "end_date": end.isoformat() if end else None,
    }


# ---------- health and auth ----------

@app.get("/api/health")
def health(conn: Any = Depends(get_conn)) -> dict:
    conn.execute("SELECT 1").fetchone()
    return {"status": "ok", "database": "postgres" if os.environ.get("DATABASE_URL") else "sqlite"}


class Credentials(BaseModel):
    email: str = Field(max_length=200)
    password: str = Field(max_length=200)


@app.post("/api/auth/register", status_code=201)
def register(body: Credentials, conn: Any = Depends(get_conn)) -> dict:
    try:
        user_id = auth.register(conn, body.email, body.password)
    except auth.AuthError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return _session_response({"id": user_id, "email": auth.normalize_email(body.email)})


@app.post("/api/auth/login")
def login(body: Credentials, conn: Any = Depends(get_conn)) -> dict:
    user = auth.authenticate(conn, body.email, body.password)
    if user is None:
        raise HTTPException(status_code=401, detail="האימייל או הסיסמה שגויים")
    return _session_response(user)


@app.get("/api/auth/me")
def me(user: dict = Depends(current_user)) -> dict:
    return user


# ---------- products ----------

class ProductIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    brand: str | None = Field(default=None, max_length=100)
    model: str | None = Field(default=None, max_length=100)
    store: str | None = Field(default=None, max_length=200)
    price: float | None = Field(default=None, ge=0)
    currency: str | None = Field(default="ILS", max_length=10)
    purchase_date: date | None = None
    warranty_months: int | None = Field(default=None, ge=0, le=240)
    room: str | None = Field(default=None, max_length=100)
    support_phone: str | None = Field(default=None, max_length=40)
    notes: str | None = Field(default=None, max_length=2000)


class ProductPatch(ProductIn):
    name: str | None = Field(default=None, min_length=1, max_length=200)  # type: ignore[assignment]


@app.get("/api/products")
def list_products(
    room: str | None = None,
    lead: int = Query(default=DEFAULT_LEAD, ge=1, le=365),
    user: dict = Depends(current_user),
    conn: Any = Depends(get_conn),
) -> list[dict]:
    rows = db.list_products(conn, room=room, user_id=user["id"])
    return [_enriched(p, lead) for p in rows]


@app.get("/api/rooms")
def list_rooms(user: dict = Depends(current_user), conn: Any = Depends(get_conn)) -> list[str]:
    return db.list_rooms(conn, user_id=user["id"])


@app.post("/api/products", status_code=201)
def create_product(
    body: ProductIn,
    lead: int = Query(default=DEFAULT_LEAD, ge=1, le=365),
    user: dict = Depends(current_user),
    conn: Any = Depends(get_conn),
) -> dict:
    fields = body.model_dump(exclude_none=True)
    product_id = db.add_product(conn, user_id=user["id"], **fields)
    return _enriched(_owned_product(conn, product_id, user), lead)


@app.post("/api/products/with-document", status_code=201)
def create_product_with_document(
    product: str = Form(...),
    kind: str = Form(...),
    file: UploadFile = File(...),
    user: dict = Depends(current_user),
    conn: Any = Depends(get_conn),
) -> dict:
    """Save one new product and its required document together."""
    try:
        body = ProductIn.model_validate_json(product)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail="בדקו את פרטי המוצר ונסו שוב.") from exc
    if not body.name.strip():
        raise HTTPException(status_code=422, detail="צריך למלא את שם המוצר.")
    if kind not in DOCUMENT_KINDS:
        raise HTTPException(status_code=400, detail="סוג מסמך לא תקין")
    filename = file.filename or ""
    content = _read_upload(file)
    expected = storage.EXTENSION_TYPES.get(Path(filename).suffix.lower())
    if expected is None or storage.detect_type(content) != expected:
        raise HTTPException(status_code=400, detail="בחרו תמונה או קובץ PDF תקין.")
    rel, digest = storage.save_upload(DATA_DIR, filename, content)
    try:
        product_id = db.add_product(conn, user_id=user["id"], commit=False, **body.model_dump(exclude_none=True))
        db.add_document(conn, product_id, kind, rel, digest, commit=False)
        result = _enriched(_owned_product(conn, product_id, user), DEFAULT_LEAD)
        conn.commit()
    except Exception:
        conn.rollback()
        storage.delete_file(DATA_DIR, rel)
        raise
    return result


@app.get("/api/products/{product_id}")
def get_product(
    product_id: int,
    lead: int = Query(default=DEFAULT_LEAD, ge=1, le=365),
    user: dict = Depends(current_user),
    conn: Any = Depends(get_conn),
) -> dict:
    product = _owned_product(conn, product_id, user)
    documents = db.list_documents(conn, product_id)
    return {**_enriched(product, lead), "documents": documents}


@app.patch("/api/products/{product_id}")
def update_product(
    product_id: int,
    body: ProductPatch,
    lead: int = Query(default=DEFAULT_LEAD, ge=1, le=365),
    user: dict = Depends(current_user),
    conn: Any = Depends(get_conn),
) -> dict:
    _owned_product(conn, product_id, user)
    fields = body.model_dump(exclude_unset=True)
    if "purchase_date" in fields and fields["purchase_date"] is not None:
        fields["purchase_date"] = fields["purchase_date"].isoformat()
    db.update_product(conn, product_id, **{k: v for k, v in fields.items() if v is not None})
    return _enriched(_owned_product(conn, product_id, user), lead)


@app.delete("/api/products/{product_id}", status_code=204)
def delete_product(
    product_id: int, user: dict = Depends(current_user), conn: Any = Depends(get_conn)
) -> Response:
    _owned_product(conn, product_id, user)
    for doc in db.list_documents(conn, product_id):
        storage.delete_file(DATA_DIR, doc["file_path"])
    db.delete_product(conn, product_id)
    return Response(status_code=204)


# ---------- documents and AI ----------

def _read_upload(upload: UploadFile) -> bytes:
    content = upload.file.read(storage.MAX_BYTES + 1)
    if len(content) > storage.MAX_BYTES:
        raise HTTPException(status_code=413, detail="הקובץ גדול מדי (עד 10MB)")
    return content


@app.post("/api/products/{product_id}/documents", status_code=201)
def upload_document(
    product_id: int,
    kind: str = Form(...),
    file: UploadFile = File(...),
    user: dict = Depends(current_user),
    conn: Any = Depends(get_conn),
) -> dict:
    _owned_product(conn, product_id, user)
    if kind not in DOCUMENT_KINDS:
        raise HTTPException(status_code=400, detail="סוג מסמך לא תקין")
    try:
        rel, digest = storage.save_upload(DATA_DIR, file.filename or "", _read_upload(file))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    doc_id = db.add_document(conn, product_id, kind, rel, digest)
    return db.get_document(conn, doc_id)


@app.get("/api/documents/{document_id}/file")
def download_document(
    document_id: int, user: dict = Depends(current_user), conn: Any = Depends(get_conn)
) -> Response:
    doc = db.get_document(conn, document_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="המסמך לא נמצא")
    _owned_product(conn, doc["product_id"], user)  # 404 if not the owner's
    path = storage.absolute_path(DATA_DIR, doc["file_path"])
    if not path.exists():
        raise HTTPException(status_code=404, detail="הקובץ לא נמצא בשרת")
    return Response(
        content=path.read_bytes(),
        media_type=storage.media_type_for(doc["file_path"]),
        headers={"Cache-Control": "private, no-store"},
    )


@app.post("/api/extract")
def extract(file: UploadFile = File(...), user: dict = Depends(current_user)) -> dict:
    """Read product fields from a receipt or warranty card. Nothing is saved."""
    if not os.environ.get("ANTHROPIC_API_KEY"):
        raise HTTPException(status_code=503, detail="שירות הזיהוי אינו מוגדר בשרת")
    content = _read_upload(file)
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in storage.ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail="סוג קובץ לא נתמך")
    if storage.detect_type(content) != storage.EXTENSION_TYPES[suffix]:
        raise HTTPException(status_code=400, detail="התוכן של הקובץ אינו תואם לסוג שלו")
    try:
        fields = ai_extract.extract_from_file(content, f"upload{suffix}")
    except Exception:  # noqa: BLE001 - AI output and API errors are treated as "no fields"
        log.exception("extraction failed")
        raise HTTPException(status_code=502, detail="לא הצלחנו לזהות את הפרטים. מלאו ידנית.")
    return {"fields": fields, "disclaimer": DISCLAIMER}


class QuestionIn(BaseModel):
    question: str = Field(min_length=1, max_length=1000)


@app.post("/api/products/{product_id}/ask")
def ask_assistant(
    product_id: int, body: QuestionIn, user: dict = Depends(current_user), conn: Any = Depends(get_conn)
) -> dict:
    product = _owned_product(conn, product_id, user)
    if not os.environ.get("ANTHROPIC_API_KEY"):
        raise HTTPException(status_code=503, detail="עוזר ה-AI אינו מוגדר בשרת")
    try:
        text = ai_assistant.answer(body.question, product)
    except Exception:  # noqa: BLE001
        log.exception("assistant failed")
        raise HTTPException(status_code=502, detail="העוזר לא זמין כרגע. נסו שוב.")
    return {"answer": text, "disclaimer": DISCLAIMER}


# ---------- letters, calendar, reminders ----------

@app.get("/api/products/{product_id}/letter")
def letter(
    product_id: int,
    channel: str = Query(default="whatsapp", pattern="^(whatsapp|email)$"),
    problem: str = Query(default="", max_length=1000),
    sender: str = Query(default="", max_length=100),
    user: dict = Depends(current_user),
    conn: Any = Depends(get_conn),
) -> dict:
    """Draft only. The app never sends anything to a store or service center."""
    product = _owned_product(conn, product_id, user)
    if channel == "whatsapp":
        return {"body": letters.whatsapp_message(product, problem, sender)}
    subject, body = letters.email_draft(product, problem, sender)
    return {"subject": subject, "body": body}


@app.get("/api/products/{product_id}/reminder.ics")
def reminder_ics(
    product_id: int, user: dict = Depends(current_user), conn: Any = Depends(get_conn)
) -> Response:
    product = _owned_product(conn, product_id, user)
    end = reminders.enrich(product, date.today(), DEFAULT_LEAD)["end_date"]
    if end is None:
        raise HTTPException(status_code=400, detail="חסר תאריך קנייה או תקופת אחריות")
    text = calendar_export.build_reminder_ics(product, end)
    return Response(
        content=text.encode("utf-8"),
        media_type="text/calendar; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="warranty-reminder.ics"'},
    )


@app.get("/api/reminders")
def due_reminders(
    lead: int = Query(default=DEFAULT_LEAD, ge=1, le=365),
    user: dict = Depends(current_user),
    conn: Any = Depends(get_conn),
) -> dict:
    products = db.list_products(conn, user_id=user["id"])
    due = reminders.due_reminders(products, date.today(), lead)
    items = [_enriched(p, lead) for p in due]
    return {
        "items": items,
        "expired": sum(1 for p in items if p["status"] == STATUS_EXPIRED),
        "soon": sum(1 for p in items if p["status"] == STATUS_SOON),
    }


# ---------- settings ----------

@app.get("/api/settings/accessibility")
def get_accessibility(conn: Any = Depends(get_conn), user: dict = Depends(current_user)) -> dict:
    return accessibility.load(conn)


class AccessibilityIn(BaseModel):
    key: str
    enabled: bool


@app.put("/api/settings/accessibility")
def set_accessibility(
    body: AccessibilityIn, conn: Any = Depends(get_conn), user: dict = Depends(current_user)
) -> dict:
    if body.key not in accessibility.OPTIONS:
        raise HTTPException(status_code=400, detail="אפשרות לא מוכרת")
    accessibility.save(conn, body.key, body.enabled)
    return accessibility.load(conn)


@app.delete("/api/data", status_code=204)
def delete_my_data(user: dict = Depends(current_user), conn: Any = Depends(get_conn)) -> Response:
    """Delete this account's products and their files. The account itself is kept."""
    for product in db.list_products(conn, user_id=user["id"]):
        for doc in db.list_documents(conn, product["id"]):
            storage.delete_file(DATA_DIR, doc["file_path"])
        db.delete_product(conn, product["id"])
    return Response(status_code=204)


@app.get("/api/config")
def public_config() -> dict:
    """Non-secret settings the frontend needs."""
    return {
        "disclaimer": DISCLAIMER,
        "reminder_lead_days": DEFAULT_LEAD,
        "ai_enabled": bool(os.environ.get("ANTHROPIC_API_KEY")),
        "accessibility_options": {k: v[0] for k, v in accessibility.OPTIONS.items()},
    }
