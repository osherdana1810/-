from app.security import make_token, read_token


def test_token_round_trip():
    token = make_token(7, "secret", now=1000)
    assert read_token(token, "secret", now=1001) == 7


def test_token_rejects_wrong_secret_and_expiry():
    token = make_token(7, "secret", now=1000)
    assert read_token(token, "other", now=1001) is None
    assert read_token(token, "secret", now=10**10) is None


def test_token_rejects_tampering_and_garbage():
    token = make_token(7, "secret", now=1000)
    payload, sig = token.split(".")
    assert read_token(payload + "." + "0" * len(sig), "secret", now=1001) is None
    assert read_token("", "secret") is None
    assert read_token("not-a-token", "secret") is None
