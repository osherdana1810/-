"""Seed the warranty database with synthetic demo data.

All names, prices, phone numbers and documents are invented. Warranty dates are
relative to today, so the demo always shows a mix of "ok", "soon" and "expired".

Usage (from the project root):
    python scripts/seed_data.py                 # Neon if DATABASE_URL is set in .env.local, else local SQLite
    python scripts/seed_data.py --sqlite        # force the local SQLite file
    python scripts/seed_data.py --append        # add even if products already exist
    python scripts/seed_data.py --user-email you@example.com   # assign demo products to that account

The script never deletes rows. By default it stops if the table already has products.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from core import db, storage  # noqa: E402

DATA_DIR = ROOT / "data"
SQLITE_PATH = DATA_DIR / "warranty.db"

# Each entry: product fields plus how many days ago it was bought.
# days_ago + warranty_months decides whether the warranty is ok, soon or expired today.
PRODUCTS = [
    {"name": "מקרר", "brand": "Samsung", "model": "RT38K5932SL", "store": "חנות החשמל הירוקה",
     "price": 3490, "warranty_months": 24, "room": "מטבח", "days_ago": 60,
     "phone": "03-000-0001", "receipt": True,
     "extraction": {"name": "מקרר", "brand": "Samsung", "model": "RT38K5932SL", "price": 3490,
                    "currency": "ILS", "warranty_months": 24}},
    {"name": "מכונת כביסה", "brand": "Bosch", "model": "WAT28461IL", "store": "סופר-חשמל רחובות",
     "price": 2590, "warranty_months": 12, "room": "חדר כביסה", "days_ago": 350,
     "phone": "03-000-0002", "receipt": True, "warranty_doc": True,
     "extraction": {"name": "מכונת כביסה", "brand": "Bosch", "model": "WAT28461IL", "price": 2590,
                    "currency": "ILS", "warranty_months": 12}},
    {"name": "מדיח כלים", "brand": "Electra", "model": "EDW 60 SILVER", "store": "אלקטרה סניף מרכז",
     "price": 2190, "warranty_months": 12, "room": "מטבח", "days_ago": 400,
     "phone": "1-800-000-003", "receipt": True},
    {"name": "טלוויזיה", "brand": "LG", "model": "OLED55C3", "store": "KSP מחשבים",
     "price": 4990, "warranty_months": 24, "room": "סלון", "days_ago": 200,
     "phone": "1-800-000-004", "receipt": True, "warranty_doc": True},
    {"name": "מחשב נייד", "brand": "Lenovo", "model": "ThinkPad T14", "store": "עמדה - סניף דיזנגוף",
     "price": 5200, "warranty_months": 24, "room": "משרד", "days_ago": 500,
     "phone": "1-800-000-005", "receipt": True},
    {"name": "טלפון", "brand": "Samsung", "model": "Galaxy S24", "store": "סלקום",
     "price": 3290, "warranty_months": 12, "room": "חדר שינה", "days_ago": 300,
     "phone": "1-800-000-006", "receipt": False},
    {"name": "תנור אפייה", "brand": "Bosch", "model": "HBG656BS1", "store": "סופר-חשמל רחובות",
     "price": 2890, "warranty_months": 24, "room": "מטבח", "days_ago": 40,
     "phone": "03-000-0007", "receipt": True},
    {"name": "שואב אבק", "brand": "Dyson", "model": "V15 Detect", "store": "הפלאפון",
     "price": 2790, "warranty_months": 24, "room": "סלון", "days_ago": 330,
     "phone": "1-800-000-008", "receipt": True},
    {"name": "מזגן", "brand": "Tadiran", "model": "Inverter 3.5", "store": "חשמל לכל הבית",
     "price": 3190, "warranty_months": 36, "room": "חדר שינה", "days_ago": 1000,
     "phone": "03-000-0009", "receipt": False},
    {"name": "מייבש כביסה", "brand": "Electrolux", "model": "EW6CR427W", "store": "חנות החשמל הירוקה",
     "price": 2290, "warranty_months": 12, "room": "חדר כביסה", "days_ago": 363,
     "phone": "03-000-0010", "receipt": True},
    {"name": "מיקסר", "brand": "KitchenAid", "model": "Artisan 5KSM175", "store": "",
     "price": None, "warranty_months": 12, "room": None, "days_ago": 20,
     "phone": "", "receipt": False},
    {"name": "אוזניות אלחוטיות", "brand": "Sony", "model": "WH-1000XM5", "store": "KSP מחשבים",
     "price": 1290, "warranty_months": None, "room": "סלון", "days_ago": None,
     "phone": "1-800-000-012", "receipt": False},
]


def _placeholder_pdf(text: str) -> bytes:
    """A tiny, obviously synthetic PDF-like file. Real receipts are not used anywhere."""
    body = f"SYNTHETIC DEMO DOCUMENT - {text}\n".encode("utf-8")
    return b"%PDF-1.4\n% synthetic demo, not a real receipt\n" + body + b"%%EOF\n"


def seed(conn, today: date, append: bool, data_dir: Path, user_id: int | None = None) -> dict:
    existing = conn.execute("SELECT COUNT(*) AS n FROM products").fetchone()["n"]
    if existing and not append:
        raise SystemExit(
            f"Database already has {existing} products. Re-run with --append to add demo rows anyway."
        )

    counts = {"products": 0, "documents": 0, "extractions": 0}
    for item in PRODUCTS:
        purchase = None
        if item["days_ago"] is not None:
            purchase = (today - timedelta(days=item["days_ago"])).isoformat()
        product_id = db.add_product(
            conn,
            user_id=user_id,
            name=item["name"],
            brand=item["brand"],
            model=item["model"],
            store=item["store"] or None,
            price=item["price"],
            currency="ILS",
            purchase_date=purchase,
            warranty_months=item["warranty_months"],
            room=item["room"],
            support_phone=item["phone"] or None,
            notes="נתוני דוגמה סינתטיים",
        )
        counts["products"] += 1

        if item.get("receipt"):
            payload = _placeholder_pdf(f"receipt for {item['name']}")
            rel, digest = storage.save_upload(data_dir, "receipt.pdf", payload)
            doc_id = db.add_document(conn, product_id, "receipt", rel, digest)
            counts["documents"] += 1
            if item.get("extraction"):
                db.add_extraction(conn, doc_id, json.dumps(item["extraction"], ensure_ascii=False))
                counts["extractions"] += 1

        if item.get("warranty_doc"):
            payload = _placeholder_pdf(f"warranty card for {item['name']}")
            rel, digest = storage.save_upload(data_dir, "warranty.pdf", payload)
            db.add_document(conn, product_id, "warranty", rel, digest)
            counts["documents"] += 1
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--sqlite", action="store_true", help="use the local SQLite file")
    parser.add_argument("--append", action="store_true", help="add rows even if products exist")
    parser.add_argument("--user-email", help="assign the demo products to this existing account")
    args = parser.parse_args()

    if not args.sqlite:
        try:
            from dotenv import load_dotenv

            load_dotenv(ROOT.parent / ".env.local")
            load_dotenv(ROOT / ".env")
        except ImportError:
            pass
    database_url = None if args.sqlite else (os.environ.get("DATABASE_URL") or None)

    conn = db.connect(SQLITE_PATH, database_url)
    try:
        user_id = None
        if args.user_email:
            user = db.get_user_by_email(conn, args.user_email.strip().lower())
            if user is None:
                raise SystemExit("No account with that email. Sign up in the app first.")
            user_id = user["id"]
        counts = seed(conn, date.today(), args.append, DATA_DIR, user_id)
    finally:
        conn.close()

    target = "Neon Postgres" if database_url else "local SQLite"
    print(f"Seeded {target}: {counts}")


if __name__ == "__main__":
    main()
