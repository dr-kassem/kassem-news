"""Tests for uploaded news-video storage (app.media)."""
from __future__ import annotations

import asyncio
from io import BytesIO

import pytest
from fastapi import HTTPException
from starlette.datastructures import UploadFile

from app import media
from app.config import settings


MP4_HEAD = b"\x00\x00\x00\x18ftypisom\x00\x00\x02\x00isomiso2mp41"
WEBM_HEAD = b"\x1a\x45\xdf\xa3\x9f\x42\x86\x81\x01\x42\xf7\x81\x01\x42\xf2\x81\x04"


def _upload(data: bytes, filename: str) -> UploadFile:
    return UploadFile(file=BytesIO(data), filename=filename)


@pytest.fixture()
def uploads_tmp(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "uploads_dir", str(tmp_path))
    return tmp_path


def test_save_video_writes_file_and_returns_url(uploads_tmp):
    data = MP4_HEAD + b"fake-mp4-bytes"
    info = asyncio.run(media.save_video(_upload(data, "clip.mp4"), "http://127.0.0.1:8000"))

    name = info["filename"]
    assert name.endswith(".mp4")
    assert info["url"] == f"http://127.0.0.1:8000/uploads/{name}"
    assert info["size_bytes"] == len(data)
    assert (uploads_tmp / name).read_bytes() == data


def test_save_video_rejects_bad_extension(uploads_tmp):
    with pytest.raises(HTTPException) as exc:
        asyncio.run(media.save_video(_upload(MP4_HEAD, "malware.exe"), "http://x"))
    assert exc.value.status_code == 400
    assert list(uploads_tmp.iterdir()) == []


def test_save_video_rejects_fake_container(uploads_tmp):
    with pytest.raises(HTTPException) as exc:
        asyncio.run(media.save_video(_upload(b"<html><script>alert(1)</script></html>", "clip.mp4"), "http://x"))
    assert exc.value.status_code == 400
    assert list(uploads_tmp.iterdir()) == []


def test_save_video_rejects_empty_file(uploads_tmp):
    with pytest.raises(HTTPException) as exc:
        asyncio.run(media.save_video(_upload(b"", "clip.mp4"), "http://x"))
    assert exc.value.status_code == 400
    assert list(uploads_tmp.iterdir()) == []


def test_save_video_enforces_max_size(uploads_tmp, monkeypatch):
    monkeypatch.setattr(settings, "max_video_mb", 0)  # any byte exceeds the limit
    with pytest.raises(HTTPException) as exc:
        asyncio.run(media.save_video(_upload(MP4_HEAD + b"x" * 10, "clip.mp4"), "http://x"))
    assert exc.value.status_code == 413
    # No partially written file is left behind.
    assert list(uploads_tmp.iterdir()) == []


def test_delete_video_removes_file_and_ignores_traversal(uploads_tmp):
    info = asyncio.run(media.save_video(_upload(WEBM_HEAD + b"data", "clip.webm"), "http://x"))
    target = uploads_tmp / info["filename"]
    assert target.exists()

    media.delete_video(info["url"])
    assert not target.exists()

    # A traversal attempt must never touch files outside the uploads dir.
    outside = uploads_tmp.parent / "secret.mp4"
    outside.write_bytes(b"keep")
    media.delete_video("../secret.mp4")
    assert outside.exists()
