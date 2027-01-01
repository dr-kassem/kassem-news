from fastapi.testclient import TestClient

from app.main import _client_ip, app


def test_security_headers_present():
    client = TestClient(app)
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.headers["x-content-type-options"] == "nosniff"
    assert res.headers["x-frame-options"] == "DENY"
    assert "strict-origin-when-cross-origin" in res.headers["referrer-policy"]
    assert "camera=()" in res.headers["permissions-policy"]


def test_client_ip_prefers_cloudflare_header():
    class FakeRequest:
        headers = {"cf-connecting-ip": "203.0.113.9"}
        client = type("Addr", (), {"host": "127.0.0.1"})()

    assert _client_ip(FakeRequest()) == "203.0.113.9"
