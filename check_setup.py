"""Phase 1 verification script: checks Qdrant connectivity and loads all 3 FastEmbed models."""

import sys
from pathlib import Path

# Allow importing `app.config` from backend/ when running from the project root
BACKEND_DIR = Path(__file__).resolve().parent / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastembed import SparseTextEmbedding, TextEmbedding
from fastembed.rerank.cross_encoder import TextCrossEncoder
from qdrant_client import QdrantClient

from app.config import settings


def check_qdrant() -> None:
    """Verify connection to the Qdrant server."""
    print(f"[1/4] Connecting to Qdrant at {settings.QDRANT_URL} ...")
    client = QdrantClient(
        url=settings.QDRANT_URL,
        api_key=settings.QDRANT_API_KEY,
        timeout=settings.QDRANT_TIMEOUT,
    )
    collections = client.get_collections()
    names = [col.name for col in collections.collections]
    print(f"      OK - Connected to Qdrant. Existing collections: {names}")


def check_dense_model() -> None:
    """Load the dense embedding model and run a test embedding."""
    print(f"[2/4] Loading dense model: {settings.DENSE_MODEL_NAME} ...")
    model = TextEmbedding(model_name=settings.DENSE_MODEL_NAME)
    vector = next(model.embed(["Hybrid retrieval combines semantic and keyword search."]))
    print(f"      OK - Dense vector dimension: {len(vector)}")


def check_sparse_model() -> None:
    """Load the BM25 sparse embedding model and run a test embedding."""
    print(f"[3/4] Loading sparse BM25 model: {settings.SPARSE_MODEL_NAME} ...")
    model = SparseTextEmbedding(model_name=settings.SPARSE_MODEL_NAME)
    sparse = next(model.embed(["Hybrid retrieval combines semantic and keyword search."]))
    print(f"      OK - Sparse non-zero tokens: {len(sparse.indices)}")


def check_reranker_model() -> None:
    """Load the cross-encoder re-ranker model and run a test scoring."""
    print(f"[4/4] Loading cross-encoder reranker: {settings.RERANKER_MODEL_NAME} ...")
    reranker = TextCrossEncoder(model_name=settings.RERANKER_MODEL_NAME)
    scores = list(
        reranker.rerank(
            "What is hybrid retrieval?",
            [
                "Hybrid retrieval combines semantic vector search with BM25 keyword search.",
                "Bananas are yellow tropical fruits.",
            ],
        )
    )
    formatted = [round(float(s), 4) for s in scores]
    print(f"      OK - Cross-encoder scores (relevant vs irrelevant): {formatted}")


def main() -> None:
    """Run all Phase 1 setup checks."""
    print("=== Hybrid Retrieval System: Phase 1 Setup Check ===")
    print(f"Project Root : {settings.DATA_DIR.parent}")
    print(f"Sample Docs  : {settings.SAMPLE_DOCS_DIR}")
    print()

    check_qdrant()
    check_dense_model()
    check_sparse_model()
    check_reranker_model()

    print()
    print("ALL CHECKS PASSED: Qdrant and all 3 FastEmbed models are ready.")


if __name__ == "__main__":
    main()
