from types import SimpleNamespace

from app import push
from app.config import settings


def test_fcm_prefs_silent_and_off():
    prefs = push._parse_prefs(
        '{"breaking":true,"strikes":true,"categories":{"urgent":true,"airstrikes":true},'
        '"modes":{"urgent":"silent","airstrikes":"off"}}'
    )
    matched, mode = push._matches_prefs(prefs, "breaking", region="lebanon", title="عاجل لبنان")
    assert matched is True
    assert mode == "silent"

    matched, mode = push._matches_prefs(prefs, "strike", strike_kind="airstrike")
    assert matched is False
    assert mode == "off"


def test_fcm_legacy_payload(monkeypatch):
    monkeypatch.setattr(settings, "fcm_server_key", "test-server-key", raising=False)
    monkeypatch.setattr(settings, "fcm_service_account_json", "", raising=False)
    captured = {}

    class FakeResponse:
        status_code = 200
        text = "ok"

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, headers=None, json=None):
            captured["url"] = url
            captured["headers"] = headers
            captured["json"] = json
            return FakeResponse()

    monkeypatch.setattr("httpx.Client", FakeClient)
    ok, status = push.send_fcm("device-token-1234567890", {
        "title": "عاجل — قاسم نيوز",
        "body": "خبر عاجل",
        "url": "/article?id=42",
        "silent": True,
    })
    assert ok is True and status == 200
    assert captured["url"] == "https://fcm.googleapis.com/fcm/send"
    assert captured["headers"]["Authorization"] == "key=test-server-key"
    assert captured["json"]["to"] == "device-token-1234567890"
    assert captured["json"]["data"]["url"] == "/article?id=42"
    assert captured["json"]["notification"]["sound"] is None


def test_broadcast_fcm_disables_dead_token(monkeypatch):
    monkeypatch.setattr(settings, "fcm_server_key", "test-server-key", raising=False)
    monkeypatch.setattr(settings, "fcm_service_account_json", "", raising=False)
    row = SimpleNamespace(
        token="dead-token-1234567890",
        prefs_json='{"breaking":true,"strikes":true,"categories":{"urgent":true}}',
        is_active=True,
    )
    monkeypatch.setattr(push, "send_fcm", lambda token, payload: (False, 404))
    db = SimpleNamespace(
        scalars=lambda *args, **kwargs: SimpleNamespace(all=lambda: [row]),
        commit=lambda: None,
        rollback=lambda: None,
    )
    sent = push.broadcast_fcm(db, "breaking", {"title": "عاجل", "body": "خبر", "url": "/"})
    assert sent == 0
    assert row.is_active is False
