"""FastAPI application entrypoint for KASSEM NEWS."""
from __future__ import annotations

import logging
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, PlainTextResponse, Response
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select

from app import media
from app.api import admin as admin_api
from app.api import auth as auth_api
from app.api import public as public_api
from app.api import push as push_api
from app.config import settings
from app.database import Base, SessionLocal, engine
from app.ingestion.scheduler import shutdown_scheduler, start_scheduler
from app.logging_config import configure_logging
from app.migrate import run_migrations
from app.models import Article, ArticleStatus
from app.publishing import ensure_default_rules

configure_logging(logging.DEBUG if settings.debug else logging.INFO)
logger = logging.getLogger("kassem.main")

_WEAK_SECRETS = {"", "change-me-in-production", "replace-with-a-long-random-secret"}
if settings.environment == "production" and settings.secret_key.strip() in _WEAK_SECRETS:
    raise RuntimeError("SECRET_KEY must be set to a strong random value in production")

SITE_URL = settings.site_url.rstrip("/")

# --- Naive in-memory rate limiter (per client IP). For multi-worker prod use
#     a shared store (Redis) or an edge rate limiter. ---
_HITS: dict[tuple[str, str], deque] = defaultdict(deque)
_RATE_LIMIT_RULES = {
    "/api/auth/login": 10,
    "/api/assistant/chat": 10,
    "/api/push/subscribe": 30,
    "/api/push/fcm/register": 30,
    "/api/push/fcm/prefs": 60,
    "/api/push/fcm/unregister": 60,
}


def _client_ip(request: Request) -> str:
    # Cloudflare overwrites CF-Connecting-IP on every request, so it is safe
    # to prefer over the proxy's socket address.
    cf_ip = request.headers.get("cf-connecting-ip", "").strip()
    return cf_ip or (request.client.host if request.client else "unknown")


def _init_db() -> bool:
    """Migrate + seed reference data; never raise so the API can still boot."""
    try:
        Base.metadata.create_all(bind=engine)
        db = SessionLocal()
        try:
            run_migrations(engine, db)
            ensure_default_rules(db)
            from app.seed import seed
            seed(db)
        finally:
            db.close()
        logger.info("database initialized")
        return True
    except Exception:  # noqa: BLE001
        logger.exception("database initialization failed; will retry")
        return False


_retry_scheduler = None


def _retry_db_init() -> None:
    if _init_db():
        shutdown_scheduler()
        start_scheduler()
        if _retry_scheduler is not None:
            _retry_scheduler.shutdown(wait=False)


@asynccontextmanager
async def lifespan(app: FastAPI):
    global _retry_scheduler
    ready = _init_db()
    start_scheduler()
    if not ready:
        from apscheduler.schedulers.background import BackgroundScheduler
        _retry_scheduler = BackgroundScheduler(timezone="UTC")
        _retry_scheduler.add_job(_retry_db_init, "interval", seconds=60,
                                 id="db-init-retry", max_instances=1)
        _retry_scheduler.start()
        logger.warning("scheduler started while database unavailable; retrying every 60s")
    logger.info("application started")
    yield
    shutdown_scheduler()
    if _retry_scheduler is not None:
        _retry_scheduler.shutdown(wait=False)
        _retry_scheduler = None
    logger.info("application stopped")


app = FastAPI(
    title=settings.app_name,
    description="منصة إخبارية رقمية عالمية — التركيز على لبنان والشرق الأوسط.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    if settings.environment == "production":
        response.headers.setdefault(
            "Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload"
        )
    if request.url.path.startswith("/api/push"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.middleware("http")
async def rate_limit(request: Request, call_next):
    path = request.url.path
    ip = _client_ip(request)
    now = time.time()
    for prefix, limit in _RATE_LIMIT_RULES.items():
        if not path.startswith(prefix):
            continue
        bucket = _HITS[(ip, prefix)]
        while bucket and now - bucket[0] > 60:
            bucket.popleft()
        if len(bucket) >= limit:
            return JSONResponse(status_code=429, content={"detail": "طلبات كثيرة جداً. حاول لاحقاً."})
        bucket.append(now)
    return await call_next(request)


@app.exception_handler(Exception)
async def unhandled_exception(request: Request, exc: Exception):
    logger.exception("unhandled error on %s", request.url.path)
    return JSONResponse(status_code=500, content={"detail": "حدث خطأ داخلي في الخادم"})


app.include_router(public_api.router)
app.include_router(auth_api.router)
app.include_router(admin_api.router)
app.include_router(push_api.router)

# Served media (uploaded news videos). ``StaticFiles`` honours HTTP Range
# requests, which browsers rely on to seek within a video.
app.mount("/uploads", StaticFiles(directory=media.uploads_root()), name="uploads")


@app.get("/", include_in_schema=False)
def root() -> dict:
    return {"app": settings.app_name, "slogan": settings.app_slogan_ar, "docs": "/docs"}


@app.get("/robots.txt", include_in_schema=False)
def robots() -> PlainTextResponse:
    content = (
        "User-agent: *\n"
        "Allow: /\n"
        "Disallow: /admin\n"
        "Disallow: /api/admin\n"
        f"Sitemap: {SITE_URL}/sitemap.xml\n"
    )
    return PlainTextResponse(content)


@app.get("/sitemap.xml", include_in_schema=False)
def sitemap() -> Response:
    db = SessionLocal()
    try:
        rows = db.scalars(
            select(Article).where(Article.status == ArticleStatus.published)
            .order_by(Article.published_at.desc()).limit(5000)
        ).all()
    finally:
        db.close()
    urls = [f"{SITE_URL}/", f"{SITE_URL}/breaking"]
    for article in rows:
        lastmod = (article.updated_at or article.received_at)
        urls.append(f"{SITE_URL}/article?id={article.id}")
        _ = lastmod  # lastmod available if needed in extended sitemap
    body = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(f"  <url><loc>{u}</loc></url>" for u in urls)
        + "\n</urlset>\n"
    )
    return Response(content=body, media_type="application/xml")
