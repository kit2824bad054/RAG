"""Two-stage Hybrid Retrieval pipeline: Qdrant (2 prefetches + RRF) -> TextCrossEncoder re-ranking."""

import re
import threading
import time
from typing import Any, Dict, List

from app.config import settings
from app.services.chunker import load_and_chunk_directory
from app.services.embeddings import embedding_service
from app.services.qdrant_store import qdrant_store

_STOP_WORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from",
    "how", "in", "is", "it", "of", "on", "or", "that", "the", "this",
    "to", "was", "what", "when", "where", "which", "who", "why", "with",
}
_TERM_PATTERN = re.compile(r"[A-Za-z0-9_/-]{2,}")


class RuntimeSearchSettings:
    """Thread-safe runtime defaults for retrieval parameters (updatable via POST /search/settings)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._values: Dict[str, Any] = {
            "prefetch_limit": settings.PREFETCH_LIMIT,
            "rerank_depth": settings.RRF_LIMIT,
            "rrf_k": settings.RRF_K,
            "dense_weight": settings.DENSE_WEIGHT,
            "bm25_weight": settings.BM25_WEIGHT,
        }

    def get(self) -> Dict[str, Any]:
        """Return a snapshot of the active retrieval settings."""
        with self._lock:
            return dict(self._values)

    def update(self, **kwargs: Any) -> Dict[str, Any]:
        """Update any non-None retrieval settings and return the new snapshot."""
        with self._lock:
            for key, value in kwargs.items():
                if value is not None and key in self._values:
                    self._values[key] = value
            return dict(self._values)


runtime_search_settings = RuntimeSearchSettings()


def extract_matched_terms(query: str, text: str) -> List[str]:
    """Return unique meaningful query terms that appear in a chunk's text."""
    if not query or not text:
        return []

    lower_text = text.lower()
    matched: List[str] = []
    seen = set()

    for token in _TERM_PATTERN.findall(query):
        lower_tok = token.lower()
        if lower_tok in _STOP_WORDS or lower_tok in seen:
            continue
        if re.search(rf"(?<!\w){re.escape(lower_tok)}(?!\w)", lower_text):
            seen.add(lower_tok)
            matched.append(token)
        elif lower_tok in lower_text and len(lower_tok) >= 4:
            seen.add(lower_tok)
            matched.append(token)

    return matched


def hybrid_search_and_rerank(
    query: str,
    top_k: int = settings.DEFAULT_TOP_K,
    prefetch_limit: int | None = None,
    rrf_limit: int | None = None,
    file_name: str | None = None,
    document_id: str | None = None,
    page: int | None = None,
    rrf_k: int | None = None,
    dense_weight: float | None = None,
    bm25_weight: float | None = None,
) -> Dict[str, Any]:
    """Run hybrid RRF retrieval followed by TextCrossEncoder re-ranking."""
    cleaned_query = query.strip()
    if not cleaned_query:
        raise ValueError("Search query cannot be empty.")

    defaults = runtime_search_settings.get()
    eff_prefetch = prefetch_limit if prefetch_limit is not None else defaults["prefetch_limit"]
    eff_rrf_depth = rrf_limit if rrf_limit is not None else defaults["rerank_depth"]
    eff_rrf_k = rrf_k if rrf_k is not None else defaults["rrf_k"]
    eff_dense_w = dense_weight if dense_weight is not None else defaults["dense_weight"]
    eff_bm25_w = bm25_weight if bm25_weight is not None else defaults["bm25_weight"]

    safe_top_k = max(1, min(top_k, settings.MAX_TOP_K))
    safe_rrf_limit = max(safe_top_k, eff_rrf_depth)
    safe_prefetch_limit = max(safe_rrf_limit, eff_prefetch)

    total_start = time.perf_counter()

    # Stage 1: Hybrid retrieval (dense + bm25 prefetches -> RRF fusion)
    hybrid_start = time.perf_counter()
    rrf_candidates = qdrant_store.hybrid_search(
        query=cleaned_query,
        limit=safe_rrf_limit,
        prefetch_limit=safe_prefetch_limit,
        file_name=file_name,
        document_id=document_id,
        page=page,
        rrf_k=eff_rrf_k,
        dense_weight=eff_dense_w,
        bm25_weight=eff_bm25_w,
    )
    hybrid_rrf_ms = (time.perf_counter() - hybrid_start) * 1000.0

    if not rrf_candidates:
        total_ms = (time.perf_counter() - total_start) * 1000.0
        return {
            "query": cleaned_query,
            "top_k": safe_top_k,
            "candidates_fetched": 0,
            "timings_ms": {
                "hybrid_rrf_ms": round(hybrid_rrf_ms, 2),
                "rerank_ms": 0.0,
                "total_ms": round(total_ms, 2),
            },
            "results": [],
        }

    # Stage 2: Cross-encoder re-ranking on every (query, chunk) pair
    rerank_start = time.perf_counter()
    candidate_texts = [candidate["text"] for candidate in rrf_candidates]
    rerank_scores = embedding_service.rerank(cleaned_query, candidate_texts)
    rerank_ms = (time.perf_counter() - rerank_start) * 1000.0

    scored_candidates: List[Dict[str, Any]] = []
    for candidate, rerank_score in zip(rrf_candidates, rerank_scores):
        scored_candidates.append(
            {
                "chunk_id": candidate["chunk_id"],
                "document_id": candidate["document_id"],
                "file_name": candidate["file_name"],
                "page": candidate["page"],
                "chunk_number": candidate["chunk_number"],
                "token_count": candidate["token_count"],
                "text": candidate["text"],
                "rank_before": candidate["rank"],
                "rrf_score": candidate["score"],
                "rerank_score": round(float(rerank_score), 6),
                "matched_terms": extract_matched_terms(cleaned_query, candidate["text"]),
            }
        )

    scored_candidates.sort(key=lambda item: item["rerank_score"], reverse=True)

    final_results: List[Dict[str, Any]] = []
    for rank_after, item in enumerate(scored_candidates[:safe_top_k], start=1):
        item["rank_after"] = rank_after
        item["rank_change"] = item["rank_before"] - rank_after
        final_results.append(item)

    total_ms = (time.perf_counter() - total_start) * 1000.0

    return {
        "query": cleaned_query,
        "top_k": safe_top_k,
        "candidates_fetched": len(rrf_candidates),
        "timings_ms": {
            "hybrid_rrf_ms": round(hybrid_rrf_ms, 2),
            "rerank_ms": round(rerank_ms, 2),
            "total_ms": round(total_ms, 2),
        },
        "results": final_results,
    }


def hybrid_search_trace(
    query: str,
    top_k: int = settings.DEFAULT_TOP_K,
    prefetch_limit: int | None = None,
    rerank_depth: int | None = None,
    rrf_k: int | None = None,
    dense_weight: float | None = None,
    bm25_weight: float | None = None,
    file_name: str | None = None,
    document_id: str | None = None,
    page: int | None = None,
) -> Dict[str, Any]:
    """Run all pipeline stages separately and return full stage-by-stage trace."""
    cleaned_query = query.strip()
    if not cleaned_query:
        raise ValueError("Search query cannot be empty.")

    defaults = runtime_search_settings.get()
    eff_prefetch = prefetch_limit if prefetch_limit is not None else defaults["prefetch_limit"]
    eff_rerank_depth = rerank_depth if rerank_depth is not None else defaults["rerank_depth"]
    eff_rrf_k = rrf_k if rrf_k is not None else defaults["rrf_k"]
    eff_dense_w = dense_weight if dense_weight is not None else defaults["dense_weight"]
    eff_bm25_w = bm25_weight if bm25_weight is not None else defaults["bm25_weight"]

    safe_top_k = max(1, min(top_k, settings.MAX_TOP_K))
    safe_rerank_depth = max(safe_top_k, eff_rerank_depth)
    safe_prefetch = max(safe_rerank_depth, eff_prefetch)

    total_start = time.perf_counter()

    # Stage 1: Dense retrieval
    dense_start = time.perf_counter()
    dense_raw = qdrant_store.semantic_search(
        query=cleaned_query,
        limit=safe_prefetch,
        file_name=file_name,
        document_id=document_id,
        page=page,
    )
    dense_ms = (time.perf_counter() - dense_start) * 1000.0
    dense_rank_map = {item["chunk_id"]: item["rank"] for item in dense_raw}

    # Stage 2: BM25 retrieval
    bm25_start = time.perf_counter()
    bm25_raw = qdrant_store.bm25_search(
        query=cleaned_query,
        limit=safe_prefetch,
        file_name=file_name,
        document_id=document_id,
        page=page,
    )
    bm25_ms = (time.perf_counter() - bm25_start) * 1000.0
    bm25_rank_map = {item["chunk_id"]: item["rank"] for item in bm25_raw}

    # Stage 3: RRF fusion in Qdrant
    rrf_start = time.perf_counter()
    rrf_raw = qdrant_store.hybrid_search(
        query=cleaned_query,
        limit=safe_rerank_depth,
        prefetch_limit=safe_prefetch,
        file_name=file_name,
        document_id=document_id,
        page=page,
        rrf_k=eff_rrf_k,
        dense_weight=eff_dense_w,
        bm25_weight=eff_bm25_w,
    )
    rrf_ms = (time.perf_counter() - rrf_start) * 1000.0

    rrf_merged: List[Dict[str, Any]] = []
    for item in rrf_raw:
        cid = item["chunk_id"]
        rrf_merged.append(
            {
                **item,
                "rrf_rank": item["rank"],
                "rrf_score": item["score"],
                "dense_rank": dense_rank_map.get(cid),
                "bm25_rank": bm25_rank_map.get(cid),
                "matched_terms": extract_matched_terms(cleaned_query, item["text"]),
            }
        )

    # Stage 4: Cross-Encoder re-ranking
    rerank_start = time.perf_counter()
    reranked_final: List[Dict[str, Any]] = []
    if rrf_merged:
        scores = embedding_service.rerank(
            cleaned_query, [item["text"] for item in rrf_merged]
        )
        scored = []
        for item, r_score in zip(rrf_merged, scores):
            scored.append(
                {
                    **item,
                    "old_rank": item["rrf_rank"],
                    "rerank_score": round(float(r_score), 6),
                }
            )
        scored.sort(key=lambda x: x["rerank_score"], reverse=True)
        for new_rank, item in enumerate(scored[:safe_top_k], start=1):
            reranked_final.append(
                {
                    **item,
                    "rank": new_rank,
                    "new_rank": new_rank,
                    "rank_change": item["old_rank"] - new_rank,
                    "score": item["rerank_score"],
                }
            )
    rerank_ms = (time.perf_counter() - rerank_start) * 1000.0
    total_ms = (time.perf_counter() - total_start) * 1000.0

    # Annotate matched_terms on dense and bm25 top lists (trimmed to top_k)
    dense_top = [
        {
            **item,
            "dense_rank": item["rank"],
            "bm25_rank": bm25_rank_map.get(item["chunk_id"]),
            "matched_terms": extract_matched_terms(cleaned_query, item["text"]),
        }
        for item in dense_raw[:safe_top_k]
    ]
    bm25_top = [
        {
            **item,
            "dense_rank": dense_rank_map.get(item["chunk_id"]),
            "bm25_rank": item["rank"],
            "matched_terms": extract_matched_terms(cleaned_query, item["text"]),
        }
        for item in bm25_raw[:safe_top_k]
    ]

    return {
        "query": cleaned_query,
        "limit": safe_top_k,
        "applied_settings": {
            "prefetch_limit": safe_prefetch,
            "rerank_depth": safe_rerank_depth,
            "rrf_k": eff_rrf_k,
            "dense_weight": eff_dense_w,
            "bm25_weight": eff_bm25_w,
        },
        "stage_latencies_ms": {
            "dense_ms": round(dense_ms, 2),
            "bm25_ms": round(bm25_ms, 2),
            "rrf_ms": round(rrf_ms, 2),
            "rerank_ms": round(rerank_ms, 2),
            "total_ms": round(total_ms, 2),
        },
        "dense_results": dense_top,
        "bm25_results": bm25_top,
        "rrf_results": rrf_merged,
        "reranked_results": reranked_final,
    }


if __name__ == "__main__":
    embedding_service.load_models()
    stats = qdrant_store.get_collection_stats()
    if not stats["exists"] or stats["points_count"] == 0:
        chunks = load_and_chunk_directory(settings.SAMPLE_DOCS_DIR)
        qdrant_store.index_chunks(chunks)

    trace = hybrid_search_trace("ERR_CONNECTION_REFUSED exact error string", top_k=3)
    print("Stage latencies (ms):", trace["stage_latencies_ms"])
    for item in trace["reranked_results"]:
        print(
            f"Final #{item['new_rank']} (old RRF #{item['old_rank']}, "
            f"dense #{item['dense_rank']}, bm25 #{item['bm25_rank']}) | "
            f"matched={item['matched_terms']}"
        )
