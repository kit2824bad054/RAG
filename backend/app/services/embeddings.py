"""FastEmbed model wrapper for dense vectors, BM25 sparse vectors, and cross-encoder re-ranking."""

from dataclasses import dataclass
import threading
from typing import List

from fastembed import SparseTextEmbedding, TextEmbedding
from fastembed.rerank.cross_encoder import TextCrossEncoder

from app.config import settings


@dataclass(frozen=True)
class SparseVectorData:
    """Plain Python representation of a sparse vector for Qdrant."""

    indices: List[int]
    values: List[float]


class EmbeddingService:
    """Thread-safe singleton managing CPU-friendly FastEmbed models (loaded only once)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._dense_model: TextEmbedding | None = None
        self._sparse_model: SparseTextEmbedding | None = None
        self._reranker_model: TextCrossEncoder | None = None

    def load_models(self) -> None:
        """Eagerly load all three FastEmbed models into memory once."""
        self._get_dense_model()
        self._get_sparse_model()
        self._get_reranker_model()

    def is_loaded(self) -> bool:
        """Return True when all three models are initialized in memory."""
        return (
            self._dense_model is not None
            and self._sparse_model is not None
            and self._reranker_model is not None
        )

    def _get_dense_model(self) -> TextEmbedding:
        if self._dense_model is None:
            with self._lock:
                if self._dense_model is None:
                    self._dense_model = TextEmbedding(model_name=settings.DENSE_MODEL_NAME)
        return self._dense_model

    def _get_sparse_model(self) -> SparseTextEmbedding:
        if self._sparse_model is None:
            with self._lock:
                if self._sparse_model is None:
                    self._sparse_model = SparseTextEmbedding(
                        model_name=settings.SPARSE_MODEL_NAME
                    )
        return self._sparse_model

    def _get_reranker_model(self) -> TextCrossEncoder:
        if self._reranker_model is None:
            with self._lock:
                if self._reranker_model is None:
                    self._reranker_model = TextCrossEncoder(
                        model_name=settings.RERANKER_MODEL_NAME
                    )
        return self._reranker_model

    def embed_dense_passages(self, texts: List[str]) -> List[List[float]]:
        """Generate dense vectors for document chunks."""
        if not texts:
            return []
        model = self._get_dense_model()
        return [vec.tolist() for vec in model.passage_embed(texts)]

    def embed_dense_query(self, query: str) -> List[float]:
        """Generate a dense vector for a search query."""
        model = self._get_dense_model()
        vec = next(model.query_embed(query))
        return vec.tolist()

    def embed_sparse_passages(self, texts: List[str]) -> List[SparseVectorData]:
        """Generate BM25 sparse vectors for document chunks."""
        if not texts:
            return []
        model = self._get_sparse_model()
        results: List[SparseVectorData] = []
        for sparse in model.passage_embed(texts):
            results.append(
                SparseVectorData(
                    indices=[int(i) for i in sparse.indices.tolist()],
                    values=[float(v) for v in sparse.values.tolist()],
                )
            )
        return results

    def embed_sparse_query(self, query: str) -> SparseVectorData:
        """Generate a BM25 sparse vector for a search query."""
        model = self._get_sparse_model()
        sparse = next(model.query_embed(query))
        return SparseVectorData(
            indices=[int(i) for i in sparse.indices.tolist()],
            values=[float(v) for v in sparse.values.tolist()],
        )

    def rerank(self, query: str, documents: List[str]) -> List[float]:
        """Score each (query, chunk) pair using FastEmbed's TextCrossEncoder."""
        if not documents:
            return []
        model = self._get_reranker_model()
        return [float(score) for score in model.rerank(query, documents)]


embedding_service = EmbeddingService()
