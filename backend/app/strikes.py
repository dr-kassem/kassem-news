"""Live strike/raid feed for the «الغارات» section.

Sources:
- ajwa2.com public field reports (original source)
- Telegram public channel redlinkleb (additional source)

Results are cached briefly in-process.
"""
from __future__ import annotations

import logging
import re
import time
from typing import Any

import httpx

from app.config import settings
from app.ingestion.telegram import fetch_telegram_channel

logger = logging.getLogger("kassem.strikes")

AJWA2_REPORTS_URL = "https://ajwa2.com/api/v1/reports"
REDLINKLEB_URL = "https://t.me/s/redlinkleb"
CACHE_TTL_SECONDS = 60

# ajwa2 `type` code -> (Arabic label, category bucket)
_TYPE_CATALOG: dict[str, tuple[str, str]] = {
    "uav": ("مسيّرة استطلاع", "طيران"),
    "drone": ("درون", "طيران"),
    "fighter": ("طيران حربي", "طيران"),
    "helicopter": ("طيران مروحي", "طيران"),
    "tank": ("دبابة ميركافا", "ميداني"),
    "raid_fighter": ("غارة جوية حربية", "اعتداء"),
    "raid_drone": ("غارة - مسيّرة", "اعتداء"),
    "raid_helicopter": ("غارة - مروحي", "اعتداء"),
    "tank_shelling": ("قصف دبابة ميركافا", "اعتداء"),
    "bomb_drone": ("قنبلة مسيّرة", "اعتداء"),
    "bomb_quad": ("قنبلة من درون", "اعتداء"),
    "artillery": ("قصف مدفعي", "اعتداء"),
    "sweeping": ("تمشيط بالأسلحة", "اعتداء"),
    "explosion": ("تفجير", "اعتداء"),
    "infiltration": ("تسلل مشاة", "اعتداء"),
    "infantry": ("تسلل مدرّع", "اعتداء"),
    "flares": ("قنابل مضيئة", "اعتداء"),
    "shelling": ("قصف عام", "اعتداء"),
}

# Natural phenomena reported by ajwa2, out of scope for a strikes section.
_EXCLUDED_TYPES = {"lightning", "earthquake"}

# Upstream descriptions may carry an inline "(المصدر: ...)" note; the feed is
# presented under the platform's own attribution, so drop it.
_SOURCE_RE = re.compile(r"\s*[\(\[]المصدر:[^\)\]]*[\)\]]\s*")

_TG_TYPE_RULES: list[tuple[str, tuple[str, str]]] = [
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
    return _TYPE_CATALOG.get(code, ("حدث ميداني", "ميداني"))[0]


def type_category(code: str) -> str:
    return _TYPE_CATALOG.get(code, ("حدث ميداني", "ميداني"))[1]


def _clean_description(text: str) -> str:
    if not text:
        return ""
    text = _SOURCE_RE.sub(" ", text)
    return re.sub(r"\s+", " ", text).strip()


def _normalize_ajwa2(report: dict) -> dict | None:
    code = str(report.get("type") or "").strip()
    if not code or code in _EXCLUDED_TYPES:
        return None
    desc = _clean_description(report.get("description") or "")
    city = str(report.get("city_name") or "").strip()
    text = f"{city} {desc}"
    # Skip non-strike/drone false positives (e.g. motorcycle rallies).
    if code in {"uav", "drone"} and any(m in text for m in _NON_DRONE_MARKERS):
        return None
    # Skip generic uncategorized bucket from display.
    label = type_label(code)
    if code == "event" or label == "حدث ميداني":
        return None
    return {
        "id": str(report.get("id") or ""),
        "short_code": str(report.get("short_code") or ""),
        "type": code,
        "type_label": label,
        "category": type_category(code),
        "city_name": city,
        "description": desc,
        "lat": report.get("lat"),
        "lon": report.get("lon"),
        "created_at": str(report.get("created_at") or ""),
        "approximate_location": bool(report.get("approximate_location", True)),
        "location_precision_m": report.get("location_precision_m"),
        "evidence_label": str(report.get("evidence_label") or ""),
    }


def _fetch_ajwa2() -> list[dict]:
    headers = {
        "User-Agent": settings.ingestion_user_agent,
        "Accept": "application/json",
    }
    with httpx.Client(timeout=15.0, headers=headers, follow_redirects=True) as client:
        resp = client.get(AJWA2_REPORTS_URL, params={"window": "24h"})
        resp.raise_for_status()
        payload = resp.json()
    items: list[dict] = []
    for raw in payload.get("data", []) or []:
        normalized = _normalize_ajwa2(raw)
        if normalized:
            items.append(normalized)
    return items


def _detect_tg_type(text: str) -> tuple[str, str, str] | None:
    t = text or ""
    for key, (label, cat) in _TG_TYPE_RULES:
        if key in t:
            if key in ("مسيرة", "درون") and any(m in t for m in _NON_DRONE_MARKERS):
                continue
            return key, label, cat
    return None


_EMOJI_RE = re.compile(
    "["
    "\U0001F300-\U0001FAFF"
    "\U00002700-\U000027BF"
    "\U00002600-\U000026FF"
    "\U0001F1E6-\U0001F1FF"
    "\u200d\ufe0f"
    "]+",
    flags=re.UNICODE,
)


_PLACE_IGNORE = {
    "قصف_مدفعي", "قصف", "غارة", "مسيرة", "درون", "طيران", "مروحي",
    "اطلاق_نار", "إطلاق_نار", "تفجير", "توغل", "تسلل", "الخريطة_المباشرة",
    "redlink", "redlinkleb",
}


def _extract_place(text: str, limit: int = 140) -> str:
    raw = (text or "").strip()
    # Prefer a hashtag place name (e.g. #الدبشة) over type hashtags.
    tags = re.findall(r"#([\w\u0600-\u06FF_]+)", raw)
    for tag in tags:
        if tag not in _PLACE_IGNORE and not any(tag.startswith(x) for x in ("قصف", "غارة", "مسير")):
            # Convert underscores to spaces for readability.
            place = tag.replace("_", " ").strip()
            if place:
                return place[:limit]

    for line in raw.splitlines():
        line = line.strip()
        if not line:
            continue
        line = _EMOJI_RE.sub(" ", line)
        line = re.sub(r"https?://\S+", " ", line)
        line = re.sub(r"#\S+", " ", line)  # remove hashtags from fallback text
        line = re.sub(r"^[\s\-\–\|:•·▪︎●🔴🟠🟡]+", "", line).strip()
        line = re.sub(r"\s+", " ", line).strip()
        if line:
            return line[:limit]
    return "موقع غير محدد"


def _normalize_tg(item) -> dict | None:
    text = (item.summary or item.title or "").strip()
    if not text:
        return None
    # Skip daily stats posts.
    if "احصاءات نهاية اليوم" in text or "إحصاءات نهاية اليوم" in text:
        return None
    detected = _detect_tg_type(text)
    # Skip generic/unclassified posts from strikes feed.
    if detected is None:
        return None
    code, label, category = detected
    # Use full text so we can find place hashtags on later lines.
    full_text = (item.summary or item.title or "").strip()
    title = _extract_place(full_text, 140)
    desc = _EMOJI_RE.sub(" ", full_text)
    desc = re.sub(r"\s+", " ", desc).strip()
    if desc == title:
        desc = ""
    # Avoid duplicating the same text as description.
    if desc == title:
        desc = ""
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


def _fetch_redlinkleb() -> list[dict]:
    result = fetch_telegram_channel(REDLINKLEB_URL)
    if not result.ok:
        raise RuntimeError(result.error or "تعذر جلب قناة الغارات")
    items: list[dict] = []
    for it in result.items:
        normalized = _normalize_tg(it)
        if normalized:
            items.append(normalized)
    return items


def _fetch_remote() -> list[dict]:
    items: list[dict] = []
    errors: list[str] = []

    try:
        items.extend(_fetch_ajwa2())
    except Exception as exc:  # noqa: BLE001
        logger.warning("ajwa2 strikes fetch failed: %s", exc)
        errors.append("ajwa2")

    try:
        items.extend(_fetch_redlinkleb())
    except Exception as exc:  # noqa: BLE001
        logger.warning("redlinkleb strikes fetch failed: %s", exc)
        errors.append("redlinkleb")

    if not items and errors:
        raise RuntimeError("strike sources failed: " + ",".join(errors))

    # Deduplicate by id/url.
    seen: set[str] = set()
    deduped: list[dict] = []
    for item in items:
        key = str(item.get("id") or "")
        if key and key in seen:
            continue
        if key:
            seen.add(key)
        deduped.append(item)

    deduped.sort(key=lambda r: r.get("created_at") or "", reverse=True)
    return deduped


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
