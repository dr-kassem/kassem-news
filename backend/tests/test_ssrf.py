import pytest

from app.ssrf import UnsafeUrlError, safe_get, validate_public_url


@pytest.mark.parametrize("url", [
    "http://127.0.0.1:8000/admin",
    "http://localhost/secret",
    "http://169.254.169.254/latest/meta-data/",
    "http://10.0.0.5/",
    "http://[::1]/",
    "http://[::ffff:127.0.0.1]/",
    "file:///etc/passwd",
    "http://user:pass@example.com/feed",
    "http://metadata.google.internal/computeMetadata/v1/",
])
def test_ssrf_blocks_unsafe_urls(url):
    with pytest.raises(UnsafeUrlError):
        validate_public_url(url)


def test_safe_get_blocks_redirect_to_private_host(monkeypatch):
    class FakeResponse:
        status_code = 302
        headers = {"location": "http://127.0.0.1/admin"}
        url = "https://example.com/feed"

    class FakeClient:
        def get(self, url, headers=None, follow_redirects=None):
            assert follow_redirects is False
            return FakeResponse()

    with pytest.raises(UnsafeUrlError):
        safe_get(FakeClient(), "https://example.com/feed")
