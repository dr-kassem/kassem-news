"""Fetch public Telegram channel posts from the web preview (t.me/s/<channel>).

No Telegram API key required. Only works for public channels.
"""
from __future__ import annotations

import logging
import re
from datetime import datetime, timezone

import httpx
from bs4 import BeautifulSoup
from dateutil import parser as date_parser

from app.config import settings
from app.ingestion import normalize as norm
from app.ingestion.fetch import FetchResult, FetchedItem
from app.ssrf import UnsafeUrlError, safe_get

logger = logging.getLogger("kassem.ingest.telegram")

_BG_IMAGE_RE = re.compile(r"url\(['\"]?(.*?)['\"]?\)")


def normalize_channel(value: str) -> str:
    raw = (value or "").strip()
    # Accept full URLs, scheme-less URLs, or plain @username.
    raw = re.sub(r"^https?://", "", raw, flags=re.IGNORECASE)
    raw = re.sub(r"^(www\.)?t\.me/s/", "", raw, flags=re.IGNORECASE)
    raw = re.sub(r"^(www\.)?t\.me/", "", raw, flags=re.IGNORECASE)
    raw = raw.split("?")[0].split("/")[0].strip().lstrip("@")
    return raw


def channel_url(value: str) -> str:
    username = normalize_channel(value)
    return f"https://t.me/s/{username}"


def _parse_dt(node) -> datetime | None:
    time_node = node.select_one(".tgme_widget_message_date time")
    if not time_node:
        return None
    raw = time_node.get("datetime")
    if not raw:
        return None
    try:
        dt = date_parser.parse(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except (ValueError, TypeError, OverflowError):
        return None


def _extract_image(node) -> str | None:
    photo = node.select_one(".tgme_widget_message_photo_wrap")
    if photo:
        style = photo.get("style", "")
        match = _BG_IMAGE_RE.search(style)
        if match:
            return match.group(1)
    img = node.select_one(".tgme_widget_message_photo_wrap img, .link_preview_image img")
    if img and img.get("src"):
        return img["src"]
    og = node.select_one("a.link_preview_image")
    if og:
        style = og.get("style", "")
        match = _BG_IMAGE_RE.search(style)
        if match:
            return match.group(1)
    # Video thumbnail fallback
    thumb = node.select_one(".tgme_widget_message_video_thumb")
    if thumb:
        style = thumb.get("style", "")
        match = _BG_IMAGE_RE.search(style)
        if match:
            return match.group(1)
    return None


def _extract_video(node) -> str | None:
    video = node.select_one("video")
    if video and video.get("src"):
        return video["src"]
    source = node.select_one("video source")
    if source and source.get("src"):
        return source["src"]
    # Some previews use data-src.
    if video and video.get("data-src"):
        return video["data-src"]
    return None


def _extract_text(node) -> str:
    text_node = node.select_one(".tgme_widget_message_text")
    if not text_node:
        return ""
    # Keep line breaks readable.
    for br in text_node.select("br"):
        br.replace_with("\n")
    raw = text_node.get_text("\n", strip=True)
    # Normalize spaces but keep line breaks; drop URLs from the news text.
    lines = [norm.strip_urls(norm._WHITESPACE.sub(" ", line)).strip() for line in raw.splitlines()]
    lines = [line for line in lines if line]
    return "\n".join(lines)


def _extract_title(text: str) -> str:
    for line in text.splitlines():
        line = line.strip()
        if line:
            return norm.truncate(line, 500)
    return ""


def _is_useful_post(text: str) -> bool:
    clean = norm.strip_urls(text).strip()
    if len(clean) < 25:
        return False
    # Need enough words to be a real news item (not a short comment/reaction).
    words = [w for w in re.split(r"\s+", clean) if any(ch.isalpha() for ch in w)]
    if len(words) < 4:
        return False
    return True


def parse_telegram_channel_html(html: str, source_url: str, max_items: int = 40) -> list[FetchedItem]:
    soup = BeautifulSoup(html, "html.parser")
    wraps = soup.select(".tgme_widget_message_wrap")
    items: list[FetchedItem] = []
    for wrap in wraps:
        msg = wrap.select_one(".tgme_widget_message")
        if msg is None:
            continue
        text = _extract_text(msg)
        if not text:
            continue
        if not _is_useful_post(text):
            continue
        title = _extract_title(text)
        if not title:
            continue

        link_node = msg.select_one(".tgme_widget_message_date")
        link = link_node.get("href") if link_node else None
        if not link:
            data_post = msg.get("data-post")
            link = f"https://t.me/{data_post}" if data_post else source_url

        author_node = msg.select_one(".tgme_widget_message_owner_name")
        author = norm.strip_html(author_node.get_text(" ", strip=True)) if author_node else normalize_channel(source_url)

        summary = norm.truncate(text, 1000)
        if summary == title:
            summary = ""

        items.append(FetchedItem(
            title=title,
            url=link,
            summary=summary,
            author=author[:300],
            image_url=_extract_image(msg),
            video_url=_extract_video(msg),
            published_at=_parse_dt(msg),
        ))

    items.reverse()
    return items[:max_items]


def fetch_telegram_channel(feed_url: str, max_items: int = 40) -> FetchResult:
    username = normalize_channel(feed_url)
    if not username:
        return FetchResult(ok=False, items=[], error="اسم قناة تيليغرام غير صالح")

    url = channel_url(username)
    headers = {
        "User-Agent": settings.ingestion_user_agent,
        "Accept": "text/html,application/xhtml+xml",
    }
    try:
        with httpx.Client(timeout=settings.ingestion_timeout_seconds) as client:
            response = safe_get(client, url, headers=headers)
    except (httpx.HTTPError, httpx.TimeoutException, UnsafeUrlError) as exc:
        return FetchResult(ok=False, items=[], error=f"{type(exc).__name__}: {exc}")

    if response.status_code >= 400:
        return FetchResult(ok=False, items=[], error=f"HTTP {response.status_code}", http_status=response.status_code)

    items = parse_telegram_channel_html(response.text, url, max_items=max_items)
    if not items:
        return FetchResult(ok=False, items=[], error="لم يتم العثور على منشورات عامة في القناة", http_status=response.status_code)

    return FetchResult(ok=True, items=items, http_status=response.status_code)
