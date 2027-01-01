"""Web Push (VAPID) helpers.

Stores subscriptions in DB and sends notifications when matching news/strikes
appear. Delivery is best-effort: failures deactivate dead subscriptions.
"""
from __future__ import annotations

import json
import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import FcmToken, PushSubscription

logger = logging.getLogger("kassem.push")

DEFAULT_CATEGORIES = {
    "urgent": True,
    "lebanon": False,
    "south_lebanon": False,
    "gaza": False,
    "syria": False,
    "iraq": False,
    "yemen": False,
    "iran": False,
    "drones": True,
    "airstrikes": True,
    "artillery": True,
    "shelling": False,
}

DEFAULT_PREFS = {
    "breaking": True,
    "strikes": True,
    "regions": [],
    "strike_kinds": [],
    "categories": DEFAULT_CATEGORIES,
    "modes": {},
}

SOUTH_LEBANON_MARKERS = (
    "الجنوب", "جنوب لبنان", "النبطية", "صور", "بنت جبيل", "مرجعيون",
    "حاصبيا", "الخيام", "عيترون", "عيتا الشعب", "الضهيرة", "طير حرفا", "الناقورة",
)

_REGION_ALIASES = {
    "lebanon": {"lebanon"},
    "south_lebanon": {"lebanon"},
    "gaza": {"palestine", "gaza"},
    "syria": {"syria"},
    "iraq": {"iraq"},
    "yemen": {"yemen"},
    "iran": {"iran"},
}

_STRIKE_KIND_CATEGORY = {
    "drone": "drones",
    "airstrike": "airstrikes",
    "artillery": "artillery",
    "shelling": "shelling",
}


def _parse_bool_map(raw: object, defaults: dict[str, bool]) -> dict[str, bool]:
    src = raw if isinstance(raw, dict) else {}
    return {k: bool(src.get(k, v)) for k, v in defaults.items()}


def _parse_modes(raw: object) -> dict[str, str]:
    src = raw if isinstance(raw, dict) else {}
    modes: dict[str, str] = {}
    for k, v in src.items():
        if str(v) in ("instant", "silent", "off"):
            modes[str(k)] = str(v)
    return modes


def _parse_prefs(raw: str | None) -> dict:
    try:
        data = json.loads(raw or "{}")
        if isinstance(data, dict):
            merged = {**DEFAULT_PREFS, **data}
            merged["breaking"] = bool(merged.get("breaking", True))
            merged["strikes"] = bool(merged.get("strikes", True))
            merged["regions"] = [str(x) for x in (merged.get("regions") or []) if str(x).strip()]
            merged["strike_kinds"] = [str(x).lower() for x in (merged.get("strike_kinds") or []) if str(x).strip()]
            merged["categories"] = _parse_bool_map(data.get("categories"), DEFAULT_CATEGORIES)
            merged["modes"] = _parse_modes(data.get("modes"))
            return merged
    except Exception:
        pass
    return {**dict(DEFAULT_PREFS), "categories": dict(DEFAULT_CATEGORIES), "modes": {}}


def _vapid_private() -> str:
    key = (settings.vapid_private_key or "").strip()
    return key.replace("\\n", "\n")


def send_push(subscription_info: dict, payload: dict) -> tuple[bool, int | None]:
    """Return (ok, status_code)."""
    if not settings.push_configured:
        return False, None
    try:
        from pywebpush import webpush

        webpush(
            subscription_info=subscription_info,
            data=json.dumps(payload, ensure_ascii=False),
            vapid_private_key=_vapid_private(),
            vapid_claims={"sub": settings.vapid_subject},
        )
        return True, 201
    except Exception as exc:
        status = getattr(getattr(exc, "response", None), "status_code", None)
        logger.warning("push send failed status=%s err=%s", status, exc)
        return False, status


def subscription_info(row: PushSubscription) -> dict:
    return {
        "endpoint": row.endpoint,
        "keys": {"p256dh": row.p256dh, "auth": row.auth},
    }


def _mode_for(prefs: dict, key: str) -> str:
    modes = prefs.get("modes") or {}
    if key in modes:
        return modes[key]
    cats = prefs.get("categories") or {}
    if key in cats:
        return "instant" if bool(cats[key]) else "off"
    return "instant" if DEFAULT_CATEGORIES.get(key, False) else "off"


def _matches_prefs(
    prefs: dict,
    kind: str,
    *,
    region: str | None = None,
    strike_kind: str | None = None,
    title: str | None = None,
) -> tuple[bool, str]:
    """Return (matches, notification mode)."""
    text = title or ""
    if kind == "breaking":
        if not prefs.get("breaking", True):
            return False, "off"
        mode = _mode_for(prefs, "urgent")
        regions = [
            k for k in ("lebanon", "south_lebanon", "gaza", "syria", "iraq", "yemen", "iran")
            if _mode_for(prefs, k) != "off"
        ]
        if mode != "off" and not regions:
            return True, mode
        if mode == "off" and not regions:
            return False, "off"
        matched_modes: list[str] = []
        if mode != "off":
            matched_modes.append(mode)
        for key in regions:
            aliases = _REGION_ALIASES.get(key, {key})
            if region and (region in aliases or (key == "gaza" and region == "palestine")):
                if key == "south_lebanon":
                    if any(m in text for m in SOUTH_LEBANON_MARKERS):
                        matched_modes.append(_mode_for(prefs, key))
                else:
                    matched_modes.append(_mode_for(prefs, key))
            elif key == "south_lebanon" and any(m in text for m in SOUTH_LEBANON_MARKERS):
                matched_modes.append(_mode_for(prefs, key))
        if not matched_modes:
            return False, "off"
        best = "instant" if "instant" in matched_modes else matched_modes[0]
        return True, best

    if kind == "strike":
        if not prefs.get("strikes", True):
            return False, "off"
        sk = (strike_kind or "").lower()
        cat = _STRIKE_KIND_CATEGORY.get(sk, "airstrikes")
        mode = _mode_for(prefs, cat)
        if mode == "off":
            return False, "off"
        return True, mode
    return False, "off"


def broadcast(
    db: Session,
    kind: str,
    payload: dict,
    *,
    region: str | None = None,
    strike_kind: str | None = None,
    title: str | None = None,
    commit: bool = False,
) -> int:
    """Send to all active matching subscriptions. Returns sent count."""
    if not settings.push_configured:
        return 0
    rows = db.scalars(select(PushSubscription).where(PushSubscription.is_active == True)).all()  # noqa: E712
    sent = 0
    changed = False
    for row in rows:
        prefs = _parse_prefs(row.prefs_json)
        matched, mode = _matches_prefs(
            prefs, kind, region=region, strike_kind=strike_kind, title=title
        )
        if not matched:
            continue
        final_payload = {**payload}
        if mode == "silent":
            final_payload["silent"] = True
        ok, status = send_push(subscription_info(row), final_payload)
        if ok:
            sent += 1
        elif status in (404, 410):
            row.is_active = False
            changed = True
    if changed and commit:
        try:
            db.commit()
        except Exception:
            db.rollback()
    return sent


# --- Firebase Cloud Messaging (native Android APK) ---

_FCM_V1_SCOPE = "https://www.googleapis.com/auth/firebase.messaging"


def _service_account_access_token(sa: dict) -> str:
    import time
    import jwt
    import httpx

    now = int(time.time())
    assertion = {
        "iss": sa.get("client_email", ""),
        "scope": _FCM_V1_SCOPE,
        "aud": sa.get("token_uri") or "https://oauth2.googleapis.com/token",
        "iat": now,
        "exp": now + 3600,
    }
    signed = jwt.encode(assertion, sa.get("private_key", ""), algorithm="RS256")
    with httpx.Client(timeout=10.0) as client:
        r = client.post(
            sa.get("token_uri") or "https://oauth2.googleapis.com/token",
            data={
                "grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
                "assertion": signed,
            },
        )
        r.raise_for_status()
        return str(r.json()["access_token"])


def send_fcm(token: str, payload: dict) -> tuple[bool, int | None]:
    """Send one FCM message. Supports HTTP v1 (service account) and legacy server key."""
    import json as _json
    import httpx

    title = payload.get("title") or "قاسم نيوز"
    body = payload.get("body") or ""
    url = payload.get("url") or "/"
    silent = bool(payload.get("silent"))
    data = {
        "title": str(title),
        "body": str(body),
        "url": str(url),
        "tag": str(payload.get("tag") or "kassem-news"),
    }
    sa_raw = (settings.fcm_service_account_json or "").strip()
    if sa_raw and settings.fcm_project_id.strip():
        try:
            sa = _json.loads(sa_raw)
            access = _service_account_access_token(sa)
            fcm_url = (
                "https://fcm.googleapis.com/v1/projects/"
                f"{settings.fcm_project_id.strip()}/messages:send"
            )
            message: dict = {
                "token": token,
                "notification": {"title": str(title), "body": str(body)},
                "data": data,
                "android": {
                    "notification": {
                        "silent": silent,
                        "channel_id": "kassem_news_default",
                    }
                },
            }
            with httpx.Client(timeout=10.0) as client:
                r = client.post(
                    fcm_url,
                    headers={"Authorization": f"Bearer {access}"},
                    json={"message": message},
                )
                if r.status_code < 300:
                    return True, r.status_code
                logger.warning("fcm v1 failed status=%s body=%s", r.status_code, r.text[:300])
                return False, r.status_code
        except Exception as exc:
            logger.warning("fcm v1 error: %s", exc)
            return False, None

    key = (settings.fcm_server_key or "").strip()
    if key:
        try:
            with httpx.Client(timeout=10.0) as client:
                r = client.post(
                    "https://fcm.googleapis.com/fcm/send",
                    headers={
                        "Authorization": f"key={key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "to": token,
                        "notification": {
                            "title": str(title),
                            "body": str(body),
                            "sound": None if silent else "default",
                        },
                        "data": data,
                    },
                )
                if r.status_code < 300:
                    return True, r.status_code
                logger.warning("fcm legacy failed status=%s body=%s", r.status_code, r.text[:300])
                return False, r.status_code
        except Exception as exc:
            logger.warning("fcm legacy error: %s", exc)
            return False, None
    return False, None


def broadcast_fcm(
    db: Session,
    kind: str,
    payload: dict,
    *,
    region: str | None = None,
    strike_kind: str | None = None,
    title: str | None = None,
    commit: bool = False,
) -> int:
    if not settings.fcm_configured:
        return 0
    rows = db.scalars(select(FcmToken).where(FcmToken.is_active == True)).all()  # noqa: E712
    sent = 0
    changed = False
    for row in rows:
        prefs = _parse_prefs(row.prefs_json)
        matched, mode = _matches_prefs(
            prefs, kind, region=region, strike_kind=strike_kind, title=title
        )
        if not matched:
            continue
        final_payload = {**payload}
        if mode == "silent":
            final_payload["silent"] = True
        ok, status = send_fcm(row.token, final_payload)
        if ok:
            sent += 1
        elif status == 404:
            row.is_active = False
            changed = True
    if changed and commit:
        try:
            db.commit()
        except Exception:
            db.rollback()
    return sent


def notify(
    db: Session,
    kind: str,
    payload: dict,
    *,
    region: str | None = None,
    strike_kind: str | None = None,
    title: str | None = None,
    commit: bool = False,
) -> int:
    """Broadcast to both Web Push and native FCM subscribers."""
    total = broadcast(
        db, kind, payload, region=region, strike_kind=strike_kind, title=title, commit=commit
    )
    total += broadcast_fcm(
        db, kind, payload, region=region, strike_kind=strike_kind, title=title, commit=commit
    )
    return total
