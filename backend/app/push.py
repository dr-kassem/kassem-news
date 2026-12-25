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
from app.models import PushSubscription

logger = logging.getLogger("kassem.push")

DEFAULT_PREFS = {
    "breaking": True,
    "strikes": True,
    "regions": [],
    "strike_kinds": [],
}


def _parse_prefs(raw: str | None) -> dict:
    try:
        data = json.loads(raw or "{}")
        if isinstance(data, dict):
            merged = {**DEFAULT_PREFS, **data}
            merged["breaking"] = bool(merged.get("breaking", True))
            merged["strikes"] = bool(merged.get("strikes", True))
            merged["regions"] = [str(x) for x in (merged.get("regions") or []) if str(x).strip()]
            merged["strike_kinds"] = [str(x).lower() for x in (merged.get("strike_kinds") or []) if str(x).strip()]
            return merged
    except Exception:
        pass
    return dict(DEFAULT_PREFS)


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


def _matches_prefs(prefs: dict, kind: str, *, region: str | None = None, strike_kind: str | None = None) -> bool:
    if kind == "breaking":
        if not prefs.get("breaking", True):
            return False
        regions = prefs.get("regions") or []
        if regions and region and region not in regions:
            return False
        return True
    if kind == "strike":
        if not prefs.get("strikes", True):
            return False
        kinds = prefs.get("strike_kinds") or []
        if kinds and strike_kind and strike_kind.lower() not in kinds:
            return False
        return True
    return False


def broadcast(db: Session, kind: str, payload: dict, *, region: str | None = None, strike_kind: str | None = None, commit: bool = False) -> int:
    """Send to all active matching subscriptions. Returns sent count."""
    if not settings.push_configured:
        return 0
    rows = db.scalars(select(PushSubscription).where(PushSubscription.is_active == True)).all()  # noqa: E712
    sent = 0
    changed = False
    for row in rows:
        prefs = _parse_prefs(row.prefs_json)
        if not _matches_prefs(prefs, kind, region=region, strike_kind=strike_kind):
            continue
        ok, status = send_push(subscription_info(row), payload)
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
