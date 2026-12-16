"""Central configuration for the Hybrid Retrieval System backend."""

from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict

# Resolve key filesystem paths relative to this config file:
# config.py -> app/ -> backend/ -> project root
APP_DIR = Path(__file__).resolve().parent
BACKEND_DIR = APP_DIR.parent
PROJECT_ROOT = BACKEND_DIR.parent
DATA_DIR = PROJECT_ROOT / "data"
SAMPLE_DOCS_DIR = DATA_DIR / "sample_docs"


class Settings(BaseSettings):
    """Application settings loaded from environment variables or backend/.env."""

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Application metadata
    APP_NAME: str = "Hybrid Retrieval System API"
    APP_VERSION: str = "1.0.0"
    DEBUG: bool = False

    # Filesystem paths
    DATA_DIR: Path = DATA_DIR
    SAMPLE_DOCS_DIR: Path = SAMPLE_DOCS_DIR
    SQLITE_DB_PATH: Path = DATA_DIR / "rag_app.db"

    # Qdrant connection & collection configuration
    QDRANT_URL: str = "http://127.0.0.1:6333"
    QDRANT_API_KEY: str | None = None
    QDRANT_COLLECTION_NAME: str = "hybrid_documents"
    QDRANT_TIMEOUT: int = 30

    # Named vector fields stored in Qdrant
    DENSE_VECTOR_NAME: str = "dense"
    SPARSE_VECTOR_NAME: str = "bm25"
    DENSE_VECTOR_SIZE: int = 384

    # CPU-friendly FastEmbed models
    DENSE_MODEL_NAME: str = "BAAI/bge-small-en-v1.5"
    SPARSE_MODEL_NAME: str = "Qdrant/bm25"
    RERANKER_MODEL_NAME: str = "Xenova/ms-marco-MiniLM-L-6-v2"

    # Chunking limits (tokens)
    CHUNK_SIZE_TOKENS: int = 300
    CHUNK_OVERLAP_TOKENS: int = 50
    MIN_CHUNK_TOKENS: int = 15

    # Ingestion limits
    MAX_FILE_SIZE_MB: int = 10
    ALLOWED_EXTENSIONS: List[str] = [".txt", ".md", ".pdf"]
    UPSERT_BATCH_SIZE: int = 64

    # Retrieval & re-ranking limits
    PREFETCH_LIMIT: int = 50
    RRF_LIMIT: int = 30
    RRF_K: int = 60
    DENSE_WEIGHT: float = 1.0
    BM25_WEIGHT: float = 1.0
    DEFAULT_TOP_K: int = 5
    MAX_TOP_K: int = 20

    # Frontend CORS origins
    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]


settings = Settings()
