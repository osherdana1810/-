"""Accessibility preferences: saved per device, applied as CSS by the UI. No Streamlit imports."""
from __future__ import annotations

import sqlite3

from core import db

# Each option: key -> (Hebrew label, Hebrew help text)
OPTIONS: dict[str, tuple[str, str]] = {
    "large_text": ("טקסט גדול", "מגדיל את כל הטקסטים באפליקציה בכ-20%"),
    "high_contrast": ("ניגודיות גבוהה", "צבעים כהים וחדים יותר לקריאה טובה יותר"),
    "strong_focus": ("מיקוד מודגש", "מסגרת כחולה עבה סביב האלמנט שבחרתם במקלדת"),
    "reduced_motion": ("הפחתת תנועה", "מבטל אנימציות ומעברים"),
    "clear_links": ("קישורים וכפתורים בולטים", "קישורים עם קו תחתון, וכפתורים עם מסגרת ברורה"),
    "large_touch": ("מטרות מגע גדולות", "כפתורים ושדות בגובה מינימלי של 48 פיקסלים, נוח למגע בטלפון"),
    "readable_font": ("גופן וריווח קריאים", "גופן ברור יותר עם מרווחי אותיות ושורות גדולים יותר"),
}
DEFAULTS = {key: False for key in OPTIONS}
SETTING_PREFIX = "a11y."


def load(conn: sqlite3.Connection) -> dict[str, bool]:
    return {
        key: db.get_setting(conn, SETTING_PREFIX + key, "0") == "1"
        for key in OPTIONS
    }


def save(conn: sqlite3.Connection, key: str, enabled: bool) -> None:
    if key not in OPTIONS:
        raise KeyError(f"unknown accessibility option: {key}")
    db.set_setting(conn, SETTING_PREFIX + key, "1" if enabled else "0")


def build_css(settings: dict[str, bool]) -> str:
    """Return a <style> block for the enabled options. Empty string when all are off."""
    rules: list[str] = []
    if settings.get("large_text"):
        rules.append("html { font-size: 120%; }")
    if settings.get("high_contrast"):
        rules.append(
            ":root { --muted: #1F2937; --line: #6B7280; --brand: #064E4A; "
            "--good: #05603A; --warn: #8A3B00; --bad: #912018; }"
            " .chip { font-weight: 700; } .card { border-width: 2px; }"
            " .stApp { color: #000; }"
        )
    if settings.get("strong_focus"):
        rules.append(
            "*:focus-visible { outline: 4px solid #1D4ED8 !important; outline-offset: 3px !important; }"
        )
    if settings.get("clear_links"):
        rules.append(
            ".stApp a { text-decoration: underline; text-underline-offset: 3px; font-weight: 600; }"
            " .stButton > button { border: 2px solid currentColor !important; }"
            " .stButton > button:hover { box-shadow: 0 0 0 3px rgba(15, 118, 110, 0.35) !important; }"
            " .stButton > button:active { transform: scale(0.98); }"
        )
    if settings.get("large_touch"):
        rules.append(
            "button, input, textarea, select, [role=\"radio\"], [data-baseweb=\"select\"] > div,"
            " div[data-testid=\"stSegmentedControl\"] button, [data-testid=\"stCheckbox\"] label"
            " { min-height: 48px !important; }"
            " .stButton > button { min-width: 48px; font-size: 1.05rem; }"
            " [data-testid=\"stCheckbox\"] label, div[data-testid=\"stSegmentedControl\"] button"
            " { padding-top: 10px; padding-bottom: 10px; }"
        )
    if settings.get("readable_font"):
        rules.append(
            "@import url('https://fonts.googleapis.com/css2?family=Assistant:wght@400;600;700&display=swap');"
            " html, body, .stApp, [class*=\"css\"] { font-family: 'Assistant', system-ui, sans-serif !important;"
            " letter-spacing: 0.03em; word-spacing: 0.12em; line-height: 1.8; }"
        )
    if settings.get("reduced_motion"):
        rules.append(
            "*, *::before, *::after { transition: none !important; animation: none !important; "
            "scroll-behavior: auto !important; }"
        )
    if not rules:
        return ""
    return "<style>\n" + "\n".join(rules) + "\n</style>"
