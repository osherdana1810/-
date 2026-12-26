from core import db


def test_placeholders_become_percent_s():
    sql, _ = db.pg_sql("SELECT * FROM products WHERE id = ? AND room = ?")
    assert sql == "SELECT * FROM products WHERE id = %s AND room = %s"


def test_insert_into_id_table_returns_id():
    sql, wants_id = db.pg_sql("INSERT INTO products (name) VALUES (?)")
    assert wants_id is True
    assert sql.endswith("VALUES (%s) RETURNING id")


def test_insert_into_settings_has_no_returning():
    sql, wants_id = db.pg_sql(
        "INSERT INTO settings (key, value) VALUES (?, ?) "
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    )
    assert wants_id is False
    assert "RETURNING" not in sql
    assert "VALUES (%s, %s)" in sql


def test_postgres_schema_uses_bigserial_and_no_sqlite_keywords():
    assert "BIGSERIAL PRIMARY KEY" in db.SCHEMA_POSTGRES
    assert "AUTOINCREMENT" not in db.SCHEMA_POSTGRES
    assert "CREATE TABLE IF NOT EXISTS settings" in db.SCHEMA_POSTGRES


def test_no_database_url_uses_sqlite(tmp_path):
    conn = db.connect(tmp_path / "local.db", None)
    try:
        assert isinstance(conn, __import__("sqlite3").Connection)
    finally:
        conn.close()
