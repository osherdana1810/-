import io

import pytest
from fastapi.testclient import TestClient

from app import main
from core import db


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "SQLITE_PATH", tmp_path / "api.db")
    monkeypatch.setattr(main, "DATA_DIR", tmp_path / "data")
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    return TestClient(main.app)


def signup(client, email="parent@example.com", password="secret-pass-1"):
    response = client.post("/api/auth/register", json={"email": email, "password": password})
    assert response.status_code == 201, response.text
    return {"Authorization": f"Bearer {response.json()['token']}"}


def test_health(client):
    assert client.get("/api/health").json()["status"] == "ok"


def test_products_require_login(client):
    assert client.get("/api/products").status_code == 401
    assert client.get("/api/products", headers={"Authorization": "Bearer junk"}).status_code == 401


def test_login_and_wrong_password(client):
    signup(client)
    assert client.post("/api/auth/login", json={"email": "parent@example.com", "password": "secret-pass-1"}).status_code == 200
    bad = client.post("/api/auth/login", json={"email": "parent@example.com", "password": "wrong-pass"})
    assert bad.status_code == 401


def test_create_list_update_delete(client):
    headers = signup(client)
    created = client.post("/api/products", headers=headers, json={
        "name": "מכונת כביסה", "purchase_date": "2026-01-05", "warranty_months": 12, "room": "מטבח",
    })
    assert created.status_code == 201, created.text
    pid = created.json()["id"]
    assert created.json()["status"] in {"ok", "soon", "expired"}
    assert created.json()["end_date"] == "2027-01-05"

    listed = client.get("/api/products", headers=headers).json()
    assert [p["name"] for p in listed] == ["מכונת כביסה"]

    patched = client.patch(f"/api/products/{pid}", headers=headers, json={"warranty_months": 24})
    assert patched.json()["end_date"] == "2028-01-05"

    assert client.delete(f"/api/products/{pid}", headers=headers).status_code == 204
    assert client.get(f"/api/products/{pid}", headers=headers).status_code == 404


def test_users_cannot_see_each_others_products(client):
    owner = signup(client, "a@example.com")
    other = signup(client, "b@example.com")
    pid = client.post("/api/products", headers=owner, json={"name": "טלוויזיה"}).json()["id"]

    assert client.get("/api/products", headers=other).json() == []
    assert client.get(f"/api/products/{pid}", headers=other).status_code == 404
    assert client.delete(f"/api/products/{pid}", headers=other).status_code == 404
    assert client.get(f"/api/products/{pid}", headers=owner).status_code == 200


def test_document_upload_and_owner_only_download(client):
    owner = signup(client, "a@example.com")
    other = signup(client, "b@example.com")
    pid = client.post("/api/products", headers=owner, json={"name": "מקרר"}).json()["id"]

    upload = client.post(
        f"/api/products/{pid}/documents", headers=owner,
        data={"kind": "receipt"}, files={"file": ("receipt.pdf", io.BytesIO(b"%PDF-1.4 test"), "application/pdf")},
    )
    assert upload.status_code == 201, upload.text
    doc_id = upload.json()["id"]
    assert upload.json()["file_path"].startswith("uploads/")
    assert client.get(f"/api/documents/{doc_id}/file", headers=owner).content == b"%PDF-1.4 test"
    assert client.get(f"/api/documents/{doc_id}/file", headers=other).status_code == 404


def test_upload_rejects_bad_type(client):
    headers = signup(client)
    pid = client.post("/api/products", headers=headers, json={"name": "x"}).json()["id"]
    response = client.post(
        f"/api/products/{pid}/documents", headers=headers,
        data={"kind": "receipt"}, files={"file": ("virus.exe", io.BytesIO(b"x"), "application/octet-stream")},
    )
    assert response.status_code == 400


def test_ics_and_letter(client):
    headers = signup(client)
    pid = client.post("/api/products", headers=headers, json={
        "name": "טלוויזיה", "purchase_date": "2026-01-05", "warranty_months": 24,
    }).json()["id"]
    ics = client.get(f"/api/products/{pid}/reminder.ics", headers=headers)
    assert ics.status_code == 200 and b"BEGIN:VEVENT" in ics.content
    letter = client.get(f"/api/products/{pid}/letter", headers=headers, params={"channel": "email", "problem": "לא נדלק"})
    assert letter.status_code == 200 and "subject" in letter.json()


def test_ai_endpoints_503_without_key(client):
    headers = signup(client)
    pid = client.post("/api/products", headers=headers, json={"name": "x"}).json()["id"]
    assert client.post(f"/api/products/{pid}/ask", headers=headers, json={"question": "?"}).status_code == 503
    file = {"file": ("r.pdf", io.BytesIO(b"x"), "application/pdf")}
    assert client.post("/api/extract", headers=headers, files=file).status_code == 503


def test_accessibility_settings(client):
    headers = signup(client)
    assert client.get("/api/settings/accessibility", headers=headers).json()["large_text"] is False
    updated = client.put("/api/settings/accessibility", headers=headers, json={"key": "large_text", "enabled": True})
    assert updated.json()["large_text"] is True
    assert client.put("/api/settings/accessibility", headers=headers, json={"key": "nope", "enabled": True}).status_code == 400


def test_delete_my_data_keeps_account(client):
    headers = signup(client)
    client.post("/api/products", headers=headers, json={"name": "א"})
    assert client.delete("/api/data", headers=headers).status_code == 204
    assert client.get("/api/products", headers=headers).json() == []
    assert client.get("/api/auth/me", headers=headers).status_code == 200


def test_old_database_gets_user_column(tmp_path):
    path = tmp_path / "old.db"
    import sqlite3
    raw = sqlite3.connect(path)
    raw.executescript("CREATE TABLE products (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, created_at TEXT NOT NULL);")
    raw.commit()
    raw.close()
    conn = db.connect(path)
    columns = {r["name"] for r in conn.execute("PRAGMA table_info(products)").fetchall()}
    assert "user_id" in columns
    conn.close()
