import pytest

from core import accessibility, db


@pytest.fixture()
def conn(tmp_path):
    c = db.connect(tmp_path / "a11y.db")
    yield c
    c.close()


def test_defaults_are_all_off(conn):
    assert accessibility.load(conn) == accessibility.DEFAULTS
    assert accessibility.build_css(accessibility.DEFAULTS) == ""


def test_save_and_load_roundtrip(conn):
    accessibility.save(conn, "large_text", True)
    accessibility.save(conn, "high_contrast", True)
    accessibility.save(conn, "large_text", False)
    loaded = accessibility.load(conn)
    assert loaded["large_text"] is False
    assert loaded["high_contrast"] is True


def test_unknown_option_rejected(conn):
    with pytest.raises(KeyError):
        accessibility.save(conn, "not_an_option", True)


def test_clear_links_option_css():
    css = accessibility.build_css({"clear_links": True})
    assert "text-decoration: underline" in css
    assert "border: 2px solid currentColor" in css
    assert "clear_links" in accessibility.OPTIONS

def test_large_touch_option_css():
    css = accessibility.build_css({"large_touch": True})
    assert "min-height: 48px" in css
    assert "large_touch" in accessibility.OPTIONS

def test_readable_font_option_css():
    css = accessibility.build_css({"readable_font": True})
    assert "family=Assistant" in css
    assert "line-height: 1.8" in css
    assert "readable_font" in accessibility.OPTIONS


def test_css_for_each_option():
    css = accessibility.build_css({"large_text": True})
    assert "font-size: 120%" in css
    assert "--muted" not in css

    assert "--muted" in accessibility.build_css({"high_contrast": True})
    assert "outline: 4px solid" in accessibility.build_css({"strong_focus": True})
    assert "animation: none" in accessibility.build_css({"reduced_motion": True})
