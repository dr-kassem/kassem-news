"""Live strike/raid feed for the «الغارات» section.

Source: Telegram public channel redlinkleb only (as requested).
Results are cached briefly in-process.
"""
from __future__ import annotations

import logging
import time
from typing import Any

from app.ingestion.telegram import fetch_telegram_channel

logger = logging.getLogger("kassem.strikes")

SOURCE_URL = "https://t.me/s/redlinkleb"
CACHE_TTL_SECONDS = 60

_TYPE_RULES: list[tuple[str, tuple[str, str]]] = [
    ("درون", ("درون/مسيرة", "طيران")),
    ("مسيرة", ("درون/مسيرة", "طيران")),
    ("طيران", ("طيران حربي", "طيران")),
    ("مروحي", ("طيران مروحي", "طيران")),
    ("غارة", ("غارة جوية", "اعتداء")),
    ("قصف مدفعي", ("قصف مدفعي", "اعتداء")),
    ("قصف", ("قصف", "اعتداء")),
    ("اطلاق نار", ("إطلاق نار", "اعتداء")),
    ("إطلاق نار", ("إطلاق نار", "اعتداء")),
    ("تفجير", ("تفجير", "اعتداء")),
    ("توغل", ("توغل", "ميداني")),
    ("تسلل", ("تسلل", "ميداني")),
]

_NON_DRONE_MARKERS = ("دراجات", "نارية", "سيارات", "تضامنية", "احتجاج", "مسير شعبي")

_cache: dict[str, Any] = {"at": 0.0, "items": []}


def type_label(code: str) -> str:
    for key, (label, _cat) in _TYPE_RULES:
        if key == code:
            return label
    return "حدث ميداني"


def type_category(code: str) -> str:
    for key, (_label, cat) in _TYPE_RULES:
        if key == code:
            return cat
    return "ميداني"


def _detect_type(text: str) -> tuple[str, str, str]:
    t = text or ""
    for key, (label, cat) in _TYPE_RULES:
        if key in t:
            # Avoid misclassifying rallies/motorcades as drones.
            if key in ("مسيرة", "درون") and any(m in t for m in _NON_DRONE_MARKERS):
                continue
            return key, label, cat
    return "event", "حدث ميداني", "ميداني"


def _first_line(text: str, limit: int = 140) -> str:
    for line in (text or "").splitlines():
        line = line.strip()
        if line:
            return line[:limit]
    return "بلاغ ميداني"


def _normalize(item) -> dict:
    text = (item.summary or item.title or "").strip()
    code, label, category = _detect_type(text)
    title = _first_line(item.title or text, 140)
    desc = text if text != title else ""
    created = item.published_at.isoformat() if item.published_at else ""
    return {
        "id": item.url or title,
        "short_code": "",
        "type": code,
        "type_label": label,
        "category": category,
        "city_name": title,
        "description": desc[:1000],
        "lat": None,
        "lon": None,
        "created_at": created,
        "approximate_location": True,
        "location_precision_m": None,
        "evidence_label": "تيليغرام — redlinkleb",
    }


def _fetch_remote() -> list[dict]:
    result = fetch_telegram_channel(SOURCE_URL)
    if not result.ok:
        raise RuntimeError(result.error or "تعذر جلب قناة الغارات")
    items = [_normalize(it) for it in result.items]
    # newest first (parser already does, but keep safe)
    items.sort(key=lambda r: r.get("created_at") or "", reverse=True)
    return items


def fetch_reports() -> tuple[list[dict], float]:
    """Return ``(reports, cached_at_epoch)``."""
    now = time.time()
    if _cache["items"] and now - _cache["at"] < CACHE_TTL_SECONDS:
        return _cache["items"], _cache["at"]
    try:
        items = _fetch_remote()
    except Exception as exc:  # noqa: BLE001 - degrade gracefully on upstream errors
        logger.warning("strikes fetch failed: %s", exc)
        return _cache["items"], _cache["at"]
    _cache["items"] = items
    _cache["at"] = now
    return items, now
