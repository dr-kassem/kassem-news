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
