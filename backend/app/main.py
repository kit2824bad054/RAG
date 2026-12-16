"""FastAPI application entry point with startup model loading and CORS configuration."""

from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router
from app.config import settings
from app.services.embeddings import embedding_service
from app.services.qdrant_store import qdrant_store
from app.services.storage_db import storage_db

logger = logging.getLogger("uvicorn.error")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize SQLite, load FastEmbed models once, and ensure the Qdrant collection."""
    storage_db.init_db()
    logger.info("SQLite storage initialized at %s.", settings.SQLITE_DB_PATH)

    logger.info("Loading FastEmbed dense, BM25 sparse, and cross-encoder models...")
    embedding_service.load_models()
    logger.info("All three FastEmbed models loaded into memory.")

    try:
        created = qdrant_store.ensure_collection()
        logger.info(
            "Qdrant collection '%s' %s.",
            settings.QDRANT_COLLECTION_NAME,
            "created" if created else "ready",
        )
    except Exception as exc:
        logger.warning(
            "Could not connect to Qdrant at startup (%s). "
            "Endpoints will retry when Qdrant becomes reachable.",
            exc,
        )

    yield


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)
