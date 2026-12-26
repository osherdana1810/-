import pytest

from core import auth, db


@pytest.fixture
def conn(tmp_path):
    c = db.connect(tmp_path / "auth.db")
    yield c
    c.close()


def test_hash_is_not_plain_and_verifies():
    stored = auth.hash_password("correct horse", iterations=1000)
    assert "correct horse" not in stored
    assert auth.verify_password("correct horse", stored)
    assert not auth.verify_password("wrong password", stored)


def test_hashes_use_random_salt():
    assert auth.hash_password("same-pass", 1000) != auth.hash_password("same-pass", 1000)


def test_verify_rejects_malformed_hash():
    assert not auth.verify_password("x", "not-a-hash")
    assert not auth.verify_password("x", "md5$1$aa$bb")


def test_register_and_authenticate(conn):
    user_id = auth.register(conn, "  Parent@Example.com ", "secret-pass-1")
    assert user_id > 0
    user = auth.authenticate(conn, "parent@example.com", "secret-pass-1")
    assert user is not None and user["id"] == user_id
    assert "secret-pass-1" not in user["password_hash"]


def test_wrong_password_and_unknown_email_both_fail(conn):
    auth.register(conn, "a@example.com", "secret-pass-1")
    assert auth.authenticate(conn, "a@example.com", "nope-nope") is None
    assert auth.authenticate(conn, "missing@example.com", "secret-pass-1") is None


def test_duplicate_email_is_rejected(conn):
    auth.register(conn, "a@example.com", "secret-pass-1")
    with pytest.raises(auth.AuthError):
        auth.register(conn, "A@example.com", "another-pass-2")


def test_short_password_is_rejected(conn):
    with pytest.raises(auth.AuthError):
        auth.register(conn, "a@example.com", "short")
    assert db.count_users(conn) == 0


@pytest.mark.parametrize("bad", ["", "no-at-sign", "a@b", "a b@c.com"])
def test_invalid_email_is_rejected(conn, bad):
    with pytest.raises(auth.AuthError):
        auth.register(conn, bad, "secret-pass-1")
