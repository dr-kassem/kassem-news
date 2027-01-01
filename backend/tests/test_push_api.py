from fastapi.testclient import TestClient

from app.main import app


def test_fcm_token_validation_and_no_store_headers():
    client = TestClient(app)
    res = client.post("/api/push/fcm/register", json={"token": "<script>alert(1)</script>"})
    assert res.status_code == 400
    assert res.headers["cache-control"] == "no-store"

    res = client.post("/api/push/fcm/prefs/get", json={"token": "a" * 40})
    assert res.status_code == 200
    assert res.json()["ok"] is True
