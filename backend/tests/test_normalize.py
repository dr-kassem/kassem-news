from datetime import datetime, timezone

from app.ingestion import fingerprint, normalize_arabic, significant_tokens, url_hash
from app.ingestion.normalize import strip_html, strip_urls


def test_normalize_arabic_letters():
    assert normalize_arabic("أحمد أحمد أحمد") == "احمد احمد احمد"
    assert normalize_arabic("مؤسسة") == "موسسه"


def test_normalize_removes_diacritics_and_tatweel():
    assert "\u0650" not in normalize_arabic("فِي")
    assert normalize_arabic("الـــخبر") == "الخبر"


def test_significant_tokens_excludes_stopwords():
    tokens = significant_tokens("في لبنان بيروت الشرق الأوسط")
    assert "في" not in tokens
    assert "لبنان" in tokens


def test_fingerprint_is_order_insensitive():
    assert fingerprint("هجوم على الحدود في لبنان") == fingerprint("لبنان هجوم على الحدود في")


def test_url_hash_is_stable():
    assert url_hash("https://example.com/x") == url_hash("  https://example.com/x  ")


def test_strip_html_removes_markup_and_scripts():
    raw = '<p>خبر &amp; تفاصيل</p><script>alert("xss")</script><style>body{}</style>'
    out = strip_html(raw)
    assert out == "خبر & تفاصيل"
    assert "<" not in out and "alert" not in out


def test_strip_html_handles_malformed_tags():
    assert strip_html('عنوان <img src=x onerror=alert(1)') == "عنوان"
    assert strip_html('</script><b>نص</b>') == "نص"


def test_strip_urls():
    assert strip_urls("انظر https://example.com/a?q=1 و www.test.org الآن") == "انظر و الآن"
