from __future__ import annotations

import json
import re
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import FcmToken, PushSubscription
from app.push import DEFAULT_PREFS, _parse_prefs

router = APIRouter(prefix="/api/push", tags=["push"])


class PushKeys(BaseModel):
    p256dh: str
    auth: str


class SubscribeIn(BaseModel):
    endpoint: str
    keys: PushKeys
    prefs: dict | None = None


class UnsubscribeIn(BaseModel):
    endpoint: str


@router.get("/vapid-public-key")
def vapid_public_key() -> dict:
    return {"publicKey": settings.vapid_public_key.strip(), "configured": settings.push_configured}


@router.post("/subscribe")
def subscribe(payload: SubscribeIn, db: Session = Depends(get_db)) -> dict:
    endpoint = (payload.endpoint or "").strip()
    if not endpoint.startswith("https://"):
        raise HTTPException(status_code=400, detail="endpoint غير صالح")
    prefs = _parse_prefs(json.dumps(payload.prefs or {}, ensure_ascii=False))
    row = db.scalar(select(PushSubscription).where(PushSubscription.endpoint == endpoint))
    now = datetime.now(timezone.utc)
    if row is None:
        row = PushSubscription(
            endpoint=endpoint,
            p256dh=payload.keys.p256dh,
            auth=payload.keys.auth,
            prefs_json=json.dumps(prefs, ensure_ascii=False),
            is_active=True,
            created_at=now,
            last_seen_at=now,
        )
        db.add(row)
    else:
        row.p256dh = payload.keys.p256dh
        row.auth = payload.keys.auth
        row.prefs_json = json.dumps(prefs, ensure_ascii=False)
        row.is_active = True
        row.last_seen_at = now
    db.commit()
    return {"ok": True}


@router.post("/unsubscribe")
def unsubscribe(payload: UnsubscribeIn, db: Session = Depends(get_db)) -> dict:
    endpoint = (payload.endpoint or "").strip()
    row = db.scalar(select(PushSubscription).where(PushSubscription.endpoint == endpoint))
    if row:
        row.is_active = False
        row.last_seen_at = datetime.now(timezone.utc)
        db.commit()
    return {"ok": True}


@router.get("/prefs")
def get_prefs(endpoint: str, db: Session = Depends(get_db)) -> dict:
    row = db.scalar(select(PushSubscription).where(PushSubscription.endpoint == endpoint.strip()))
    if row is None:
        return {"ok": True, "prefs": DEFAULT_PREFS, "active": False}
    return {"ok": True, "prefs": _parse_prefs(row.prefs_json), "active": row.is_active}


_FCM_TOKEN_RE = re.compile(r"^[A-Za-z0-9:_\-]{20,1000}$")


def _clean_fcm_token(token: str) -> str:
    value = (token or "").strip()
    if not _FCM_TOKEN_RE.fullmatch(value):
        raise HTTPException(status_code=400, detail="token غير صالح")
    return value


class FcmTokenIn(BaseModel):
    token: str


class FcmRegisterIn(BaseModel):
    token: str
    prefs: dict | None = None


class FcmPrefsIn(BaseModel):
    token: str
    prefs: dict


@router.get("/fcm/status")
def fcm_status() -> dict:
    return {"configured": settings.fcm_configured, "mode": "v1" if settings.fcm_service_account_json.strip() else "legacy" if settings.fcm_server_key.strip() else "none"}


@router.post("/fcm/register")
def fcm_register(payload: FcmRegisterIn, db: Session = Depends(get_db)) -> dict:
    token = _clean_fcm_token(payload.token)
    prefs = _parse_prefs(json.dumps(payload.prefs or {}, ensure_ascii=False))
    now = datetime.now(timezone.utc)
    row = db.scalar(select(FcmToken).where(FcmToken.token == token))
    if row is None:
        row = FcmToken(token=token, prefs_json=json.dumps(prefs, ensure_ascii=False), is_active=True, created_at=now, last_seen_at=now)
        db.add(row)
    else:
        row.prefs_json = json.dumps(prefs, ensure_ascii=False)
        row.is_active = True
        row.last_seen_at = now
    db.commit()
    return {"ok": True, "prefs": prefs}


@router.post("/fcm/prefs/get")
def fcm_get_prefs(payload: FcmTokenIn, db: Session = Depends(get_db)) -> dict:
    token = _clean_fcm_token(payload.token)
    row = db.scalar(select(FcmToken).where(FcmToken.token == token))
    if row is None:
        return {"ok": True, "prefs": DEFAULT_PREFS, "active": False}
    return {"ok": True, "prefs": _parse_prefs(row.prefs_json), "active": row.is_active}


@router.post("/fcm/prefs")
def fcm_set_prefs(payload: FcmPrefsIn, db: Session = Depends(get_db)) -> dict:
    token = _clean_fcm_token(payload.token)
    row = db.scalar(select(FcmToken).where(FcmToken.token == token))
    if row is None:
        raise HTTPException(status_code=404, detail="token غير مسجّل")
    prefs = _parse_prefs(json.dumps(payload.prefs or {}, ensure_ascii=False))
    row.prefs_json = json.dumps(prefs, ensure_ascii=False)
    row.last_seen_at = datetime.now(timezone.utc)
    db.commit()
    return {"ok": True, "prefs": prefs}


@router.post("/fcm/unregister")
def fcm_unregister(payload: FcmTokenIn, db: Session = Depends(get_db)) -> dict:
    token = _clean_fcm_token(payload.token)
    row = db.scalar(select(FcmToken).where(FcmToken.token == token))
    if row:
        row.is_active = False
        row.last_seen_at = datetime.now(timezone.utc)
        db.commit()
    return {"ok": True}
