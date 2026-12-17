"""Qdrant vector store: collection management, batch indexing, dense/BM25 search, and RRF hybrid search."""

from datetime import datetime, timezone
from typing import Any, Dict, List

from qdrant_client import QdrantClient, models

from app.config import settings
from app.services.chunker import TextChunk, load_and_chunk_directory
from app.services.embeddings import embedding_service


class QdrantStore:
    """Manages the Qdrant collection storing both dense and BM25 sparse vectors."""

    def __init__(self) -> None:
        self._client: QdrantClient | None = None
        self.collection_name = settings.QDRANT_COLLECTION_NAME

    @property
    def client(self) -> QdrantClient:
        """Lazily initialize and reuse the QdrantClient instance."""
        if self._client is None:
            self._client = QdrantClient(
                url=settings.QDRANT_URL,
                api_key=settings.QDRANT_API_KEY or None,
                timeout=settings.QDRANT_TIMEOUT,
            )
        return self._client

    def ensure_collection(self) -> bool:
        """Create the Qdrant collection with 'dense' (cosine) and 'bm25' (IDF) if missing.

        Returns True if a new collection was created, False if it already existed.
        """
        if self.client.collection_exists(collection_name=self.collection_name):
            return False

        self.client.create_collection(
            collection_name=self.collection_name,
            vectors_config={
                settings.DENSE_VECTOR_NAME: models.VectorParams(
                    size=settings.DENSE_VECTOR_SIZE,
                    distance=models.Distance.COSINE,
                )
            },
            sparse_vectors_config={
                settings.SPARSE_VECTOR_NAME: models.SparseVectorParams(
                    modifier=models.Modifier.IDF,
                )
            },
        )

        # Speed up metadata filtering and duplicate cleanup on re-upload
        self.client.create_payload_index(
            collection_name=self.collection_name,
            field_name="document_id",
            field_schema=models.PayloadSchemaType.KEYWORD,
        )
        self.client.create_payload_index(
            collection_name=self.collection_name,
            field_name="file_name",
            field_schema=models.PayloadSchemaType.KEYWORD,
        )
        self.client.create_payload_index(
            collection_name=self.collection_name,
            field_name="page",
            field_schema=models.PayloadSchemaType.INTEGER,
        )
        return True

    def delete_document(self, document_id: str) -> bool:
        """Remove all existing chunks belonging to a document_id. Returns True if any existed."""
        if not self.client.collection_exists(collection_name=self.collection_name):
            return False

        existed = self.document_exists(document_id)
        if not existed:
            return False

        self.client.delete(
            collection_name=self.collection_name,
            points_selector=models.FilterSelector(
                filter=models.Filter(
                    must=[
                        models.FieldCondition(
                            key="document_id",
                            match=models.MatchValue(value=document_id),
                        )
                    ]
                )
            ),
            wait=True,
        )
        return True

    def document_exists(self, document_id: str) -> bool:
        """Check whether at least one chunk exists for a given document_id."""
        if not self.client.collection_exists(collection_name=self.collection_name):
            return False

        records, _ = self.client.scroll(
            collection_name=self.collection_name,
            scroll_filter=models.Filter(
                must=[
                    models.FieldCondition(
                        key="document_id",
                        match=models.MatchValue(value=document_id),
                    )
                ]
            ),
            limit=1,
            with_payload=False,
            with_vectors=False,
        )
        return len(records) > 0

    def list_documents(self) -> List[Dict[str, Any]]:
        """Aggregate and return all indexed documents from Qdrant payloads."""
        if not self.client.collection_exists(collection_name=self.collection_name):
            return []

        docs: Dict[str, Dict[str, Any]] = {}
        offset = None

        while True:
            records, next_offset = self.client.scroll(
                collection_name=self.collection_name,
                limit=256,
                offset=offset,
                with_payload=True,
                with_vectors=False,
            )
            for rec in records:
                payload = rec.payload or {}
                doc_id = str(payload.get("document_id", ""))
                if not doc_id:
                    continue
                entry = docs.setdefault(
                    doc_id,
                    {
                        "document_id": doc_id,
                        "file_name": str(payload.get("file_name", "")),
                        "chunk_count": 0,
                        "pages": set(),
                        "total_tokens": 0,
                        "uploaded_at": payload.get("uploaded_at"),
                    },
                )
                entry["chunk_count"] += 1
                entry["pages"].add(int(payload.get("page", 1)))
                entry["total_tokens"] += int(payload.get("token_count", 0))
                if not entry["uploaded_at"] and payload.get("uploaded_at"):
                    entry["uploaded_at"] = payload.get("uploaded_at")

            if next_offset is None:
                break
            offset = next_offset

        formatted: List[Dict[str, Any]] = []
        for entry in docs.values():
            formatted.append(
                {
                    "document_id": entry["document_id"],
                    "file_name": entry["file_name"],
                    "chunk_count": entry["chunk_count"],
                    "page_count": len(entry["pages"]),
                    "total_tokens": entry["total_tokens"],
                    "uploaded_at": entry["uploaded_at"],
                }
            )
        formatted.sort(key=lambda d: d["file_name"].lower())
        return formatted

    def get_document_chunks(self, document_id: str) -> List[Dict[str, Any]]:
        """Return all chunks belonging to a single document_id sorted by chunk_number."""
        if not self.client.collection_exists(collection_name=self.collection_name):
            return []

        chunks: List[Dict[str, Any]] = []
        offset = None
        doc_filter = models.Filter(
            must=[
                models.FieldCondition(
                    key="document_id",
                    match=models.MatchValue(value=document_id),
                )
            ]
        )

        while True:
            records, next_offset = self.client.scroll(
                collection_name=self.collection_name,
                scroll_filter=doc_filter,
                limit=256,
                offset=offset,
                with_payload=True,
                with_vectors=False,
            )
            for rec in records:
                payload = rec.payload or {}
                chunks.append(
                    {
                        "chunk_id": str(rec.id),
                        "document_id": str(payload.get("document_id", document_id)),
                        "file_name": str(payload.get("file_name", "")),
                        "page": int(payload.get("page", 1)),
                        "chunk_number": int(payload.get("chunk_number", 0)),
                        "token_count": int(payload.get("token_count", 0)),
                        "char_count": int(payload.get("char_count", len(payload.get("text", "")))),
                        "text": str(payload.get("text", "")),
                    }
                )
            if next_offset is None:
                break
            offset = next_offset

        chunks.sort(key=lambda c: (c["page"], c["chunk_number"]))
        return chunks

    def index_chunks(
        self,
        chunks: List[TextChunk],
        batch_size: int = settings.UPSERT_BATCH_SIZE,
    ) -> int:
        """Embed and upsert chunks with both 'dense' and 'bm25' vectors in batches."""
        if not chunks:
            return 0
        if batch_size <= 0:
            raise ValueError("batch_size must be positive.")

        self.ensure_collection()

        # Remove stale chunks for incoming document_ids before upserting so
        # re-uploading an edited shorter document never leaves leftover chunks.
        unique_doc_ids = {chunk.document_id for chunk in chunks}
        for doc_id in unique_doc_ids:
            self.delete_document(doc_id)

        uploaded_at = datetime.now(timezone.utc).isoformat()
        total_indexed = 0
        for start in range(0, len(chunks), batch_size):
            batch = chunks[start : start + batch_size]
            texts = [chunk.text for chunk in batch]

            dense_vectors = embedding_service.embed_dense_passages(texts)
            sparse_vectors = embedding_service.embed_sparse_passages(texts)

            points = [
                models.PointStruct(
                    id=chunk.chunk_id,
                    vector={
                        settings.DENSE_VECTOR_NAME: dense_vec,
                        settings.SPARSE_VECTOR_NAME: models.SparseVector(
                            indices=sparse_vec.indices,
                            values=sparse_vec.values,
                        ),
                    },
                    payload={**chunk.to_payload(), "uploaded_at": uploaded_at},
                )
                for chunk, dense_vec, sparse_vec in zip(batch, dense_vectors, sparse_vectors)
            ]

            self.client.upsert(
                collection_name=self.collection_name,
                points=points,
                wait=True,
            )
            total_indexed += len(points)

        return total_indexed

    @staticmethod
    def _build_metadata_filter(
        file_name: str | None = None,
        document_id: str | None = None,
        page: int | None = None,
    ) -> models.Filter | None:
        """Build an optional Qdrant metadata filter for file_name, document_id, or page."""
        conditions: List[models.Condition] = []
        if file_name:
            conditions.append(
                models.FieldCondition(
                    key="file_name",
                    match=models.MatchValue(value=file_name),
                )
            )
        if document_id:
            conditions.append(
                models.FieldCondition(
                    key="document_id",
                    match=models.MatchValue(value=document_id),
                )
            )
        if page is not None:
            conditions.append(
                models.FieldCondition(
                    key="page",
                    match=models.MatchValue(value=page),
                )
            )
        return models.Filter(must=conditions) if conditions else None

    @staticmethod
    def _format_points(points: List[models.ScoredPoint]) -> List[Dict[str, Any]]:
        """Convert Qdrant ScoredPoint objects into clean dictionaries."""
        results: List[Dict[str, Any]] = []
        for rank, point in enumerate(points, start=1):
            payload = point.payload or {}
            results.append(
                {
                    "rank": rank,
                    "chunk_id": str(point.id),
                    "score": round(float(point.score), 6),
                    "file_name": payload.get("file_name", ""),
                    "page": payload.get("page", 1),
                    "chunk_number": payload.get("chunk_number", 0),
                    "document_id": payload.get("document_id", ""),
                    "token_count": payload.get("token_count", 0),
                    "text": payload.get("text", ""),
                }
            )
        return results

    def semantic_search(
        self,
        query: str,
        limit: int = settings.DEFAULT_TOP_K,
        file_name: str | None = None,
        document_id: str | None = None,
        page: int | None = None,
    ) -> List[Dict[str, Any]]:
        """Search Qdrant using ONLY the dense semantic vector via query_points."""
        cleaned_query = query.strip()
        if not cleaned_query:
            return []
        if not self.client.collection_exists(collection_name=self.collection_name):
            return []

        metadata_filter = self._build_metadata_filter(
            file_name=file_name,
            document_id=document_id,
            page=page,
        )
        query_vector = embedding_service.embed_dense_query(cleaned_query)
        response = self.client.query_points(
            collection_name=self.collection_name,
            query=query_vector,
            using=settings.DENSE_VECTOR_NAME,
            query_filter=metadata_filter,
            limit=limit,
            with_payload=True,
        )
        return self._format_points(response.points)

    def bm25_search(
        self,
        query: str,
        limit: int = settings.DEFAULT_TOP_K,
        file_name: str | None = None,
        document_id: str | None = None,
        page: int | None = None,
    ) -> List[Dict[str, Any]]:
        """Search Qdrant using ONLY the BM25 sparse vector via query_points."""
        cleaned_query = query.strip()
        if not cleaned_query:
            return []
        if not self.client.collection_exists(collection_name=self.collection_name):
            return []

        sparse_query = embedding_service.embed_sparse_query(cleaned_query)
        if not sparse_query.indices:
            return []

        metadata_filter = self._build_metadata_filter(
            file_name=file_name,
            document_id=document_id,
            page=page,
        )
        response = self.client.query_points(
            collection_name=self.collection_name,
            query=models.SparseVector(
                indices=sparse_query.indices,
                values=sparse_query.values,
            ),
            using=settings.SPARSE_VECTOR_NAME,
            query_filter=metadata_filter,
            limit=limit,
            with_payload=True,
        )
        return self._format_points(response.points)

    def hybrid_search(
        self,
        query: str,
        limit: int = settings.DEFAULT_TOP_K,
        prefetch_limit: int = settings.PREFETCH_LIMIT,
        file_name: str | None = None,
        document_id: str | None = None,
        page: int | None = None,
        rrf_k: int = settings.RRF_K,
        dense_weight: float = settings.DENSE_WEIGHT,
        bm25_weight: float = settings.BM25_WEIGHT,
    ) -> List[Dict[str, Any]]:
        """Run two prefetches (dense + bm25) and fuse with weighted RRF inside Qdrant.

        Optional metadata filters are applied inside both prefetch branches so
        each retriever gathers matching candidates before RRF fusion.
        """
        cleaned_query = query.strip()
        if not cleaned_query:
            return []
        if not self.client.collection_exists(collection_name=self.collection_name):
            return []

        effective_prefetch = max(limit, prefetch_limit)
        metadata_filter = self._build_metadata_filter(
            file_name=file_name,
            document_id=document_id,
            page=page,
        )

        dense_query = embedding_service.embed_dense_query(cleaned_query)
        sparse_query = embedding_service.embed_sparse_query(cleaned_query)

        prefetches: List[models.Prefetch] = [
            models.Prefetch(
                query=dense_query,
                using=settings.DENSE_VECTOR_NAME,
                filter=metadata_filter,
                limit=effective_prefetch,
            )
        ]
        weights: List[float] = [float(dense_weight)]

        if sparse_query.indices:
            prefetches.append(
                models.Prefetch(
                    query=models.SparseVector(
                        indices=sparse_query.indices,
                        values=sparse_query.values,
                    ),
                    using=settings.SPARSE_VECTOR_NAME,
                    filter=metadata_filter,
                    limit=effective_prefetch,
                )
            )
            weights.append(float(bm25_weight))

        response = self.client.query_points(
            collection_name=self.collection_name,
            prefetch=prefetches,
            query=models.RrfQuery(rrf=models.Rrf(k=rrf_k, weights=weights)),
            limit=limit,
            with_payload=True,
        )
        return self._format_points(response.points)

    def get_collection_stats(self) -> Dict[str, Any]:
        """Return basic collection health and point count statistics."""
        if not self.client.collection_exists(collection_name=self.collection_name):
            return {
                "collection_name": self.collection_name,
                "exists": False,
                "points_count": 0,
            }

        info = self.client.get_collection(collection_name=self.collection_name)
        return {
            "collection_name": self.collection_name,
            "exists": True,
            "status": str(info.status),
            "points_count": info.points_count or 0,
        }


qdrant_store = QdrantStore()


if __name__ == "__main__":
    stats = qdrant_store.get_collection_stats()
    if not stats["exists"] or stats["points_count"] == 0:
        chunks = load_and_chunk_directory(settings.SAMPLE_DOCS_DIR)
        qdrant_store.index_chunks(chunks)

    query_1 = "ERR_CONNECTION_REFUSED and debugging memory usage"
    print(f"=== Hybrid RRF Search (Unfiltered): '{query_1}' ===")
    for hit in qdrant_store.hybrid_search(query_1, limit=3):
        preview = hit["text"].replace("\n", " ")[:120]
        print(
            f"Rank {hit['rank']} | rrf_score={hit['score']:.4f} | "
            f"{hit['file_name']} (p.{hit['page']} c.{hit['chunk_number']})"
        )
        print(f"  {preview}...")

    print()
    query_2 = "vector search"
    print(
        f"=== Hybrid RRF Search (Filtered: file_name='vector_databases.txt'): '{query_2}' ==="
    )
    for hit in qdrant_store.hybrid_search(
        query_2, limit=3, file_name="vector_databases.txt"
    ):
        preview = hit["text"].replace("\n", " ")[:120]
        print(
            f"Rank {hit['rank']} | rrf_score={hit['score']:.4f} | "
            f"{hit['file_name']} (p.{hit['page']} c.{hit['chunk_number']})"
        )
        print(f"  {preview}...")
