import io

import pytest
from fastapi.testclient import TestClient

from app import main
from core import ai_extract, storage

JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 32
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
WEBP = b"RIFF\x00\x00\x00\x00WEBPVP8 " + b"\x00" * 32
PDF = b"%PDF-1.7\n" + b"\x00" * 32


@pytest.mark.parametrize("content,expected", [
    (JPEG, "jpeg"), (PNG, "png"), (WEBP, "webp"), (PDF, "pdf"), (b"MZ\x90\x00", None), (b"", None),
])
def test_detect_type_uses_bytes_not_name(content, expected):
    assert storage.detect_type(content) == expected


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "SQLITE_PATH", tmp_path / "scan.db")
    monkeypatch.setattr(main, "DATA_DIR", tmp_path / "data")
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")
    return TestClient(main.app)


@pytest.fixture
def headers(client):
    response = client.post("/api/auth/register", json={"email": "scan@example.com", "password": "secret-pass-1"})
    return {"Authorization": f"Bearer {response.json()['token']}"}


def upload(client, headers, name, content):
    return client.post("/api/extract", headers=headers, files={"file": (name, io.BytesIO(content), "application/octet-stream")})


def test_extract_returns_fields_for_matching_image(client, headers, monkeypatch):
    seen = {}

    def fake_extract(content, relative_path, client=None):
        seen["path"] = relative_path
        return {"name": "מדיח כלים", "store": "חנות", "price": 2190, "purchase_date": "2026-11-02", "warranty_months": 24}

    monkeypatch.setattr(ai_extract, "extract_from_file", fake_extract)
    response = upload(client, headers, "receipt.jpg", JPEG)
    assert response.status_code == 200, response.text
    assert response.json()["fields"]["name"] == "מדיח כלים"
    assert seen["path"] == "upload.jpg"  # the original name is not sent on


def test_extract_rejects_renamed_file(client, headers, monkeypatch):
    monkeypatch.setattr(ai_extract, "extract_from_file", lambda *a, **k: pytest.fail("must not call AI"))
    assert upload(client, headers, "receipt.jpg", PDF).status_code == 400
    assert upload(client, headers, "receipt.png", JPEG).status_code == 400


def test_extract_rejects_unknown_extension(client, headers):
    assert upload(client, headers, "virus.exe", JPEG).status_code == 400


def test_extract_reports_ai_failure_without_details(client, headers, monkeypatch):
    def boom(*a, **k):
        raise RuntimeError("secret upstream detail")

    monkeypatch.setattr(ai_extract, "extract_from_file", boom)
    response = upload(client, headers, "receipt.jpg", JPEG)
    assert response.status_code == 502
    assert "secret" not in response.text


def test_extract_needs_login(client):
    assert upload(client, {}, "receipt.jpg", JPEG).status_code == 401


def test_extract_503_without_key(client, headers, monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY")
    assert upload(client, headers, "receipt.jpg", JPEG).status_code == 503



def test_required_document_creation_is_atomic(client, headers, monkeypatch):
    fields = {"product": '{"name":"מוצר לדוגמה"}', "kind": "receipt"}
    path = "/api/products/with-document"
    assert client.post(path, headers=headers, data=fields).status_code == 422
    assert client.post(path, headers=headers, data=fields, files={"file": ("wrong.png", PDF)}).status_code == 400
    before = client.get("/api/products", headers=headers).json()
    assert before == []
    from core import db
    original_add = db.add_document
    with monkeypatch.context() as m:
        def fail(*args, **kwargs):
            raise RuntimeError("test rollback")
        m.setattr(db, "add_document", fail)
        no_raise = TestClient(main.app, raise_server_exceptions=False)
        assert no_raise.post(path, headers=headers, data=fields, files={"file": ("sample.png", PNG)}).status_code == 500
    assert db.add_document is original_add
    assert client.get("/api/products", headers=headers).json() == before
    assert list((main.DATA_DIR / "uploads").iterdir()) == []
    response = client.post(path, headers=headers, data=fields, files={"file": ("sample.png", PNG)})
    assert response.status_code == 201, response.text
    product = client.get(f"/api/products/{response.json()['id']}", headers=headers).json()
    assert product["name"] == "מוצר לדוגמה"
    [document] = product["documents"]
    assert client.get(f"/api/documents/{document['id']}/file", headers=headers).content == PNG
