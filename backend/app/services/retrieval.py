"""Two-stage Hybrid Retrieval pipeline: Qdrant (2 prefetches + RRF top 30) -> TextCrossEncoder top 5."""

import time
from typing import Any, Dict, List

from app.config import settings
from app.services.chunker import load_and_chunk_directory
from app.services.embeddings import embedding_service
from app.services.qdrant_store import qdrant_store


def hybrid_search_and_rerank(
    query: str,
    top_k: int = settings.DEFAULT_TOP_K,
    prefetch_limit: int = settings.PREFETCH_LIMIT,
    rrf_limit: int = settings.RRF_LIMIT,
    file_name: str | None = None,
    document_id: str | None = None,
    page: int | None = None,
) -> Dict[str, Any]:
    """Run hybrid RRF retrieval (top 30) followed by TextCrossEncoder re-ranking (top 5).

    Pipeline:
      1. Qdrant query_points with two prefetches (dense + bm25, 50 each) fused via RRF -> top 30.
      2. FastEmbed TextCrossEncoder scores each (query, chunk) pair -> returns top 5.
    """
    cleaned_query = query.strip()
    if not cleaned_query:
        raise ValueError("Search query cannot be empty.")

    safe_top_k = max(1, min(top_k, settings.MAX_TOP_K))
    safe_rrf_limit = max(safe_top_k, rrf_limit)
    safe_prefetch_limit = max(safe_rrf_limit, prefetch_limit)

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


if __name__ == "__main__":
    # Load all three models once before running queries
    load_start = time.perf_counter()
    embedding_service.load_models()
    load_ms = (time.perf_counter() - load_start) * 1000.0
    print(
        f"Models loaded once in {load_ms:.2f} ms | "
        f"is_loaded={embedding_service.is_loaded()}"
    )

    stats = qdrant_store.get_collection_stats()
    if not stats["exists"] or stats["points_count"] == 0:
        chunks = load_and_chunk_directory(settings.SAMPLE_DOCS_DIR)
        qdrant_store.index_chunks(chunks)

    test_queries = [
        "How does RRF combine keyword and meaning search?",
        "ERR_CONNECTION_REFUSED exact error string",
    ]

    for q in test_queries:
        print()
        print(f"=== Hybrid (Top {settings.RRF_LIMIT}) + Cross-Encoder Re-Ranking (Top {settings.DEFAULT_TOP_K}) ===")
        print(f"Query: {q}")
        output = hybrid_search_and_rerank(q, top_k=settings.DEFAULT_TOP_K)
        timings = output["timings_ms"]
        print(
            f"Candidates: {output['candidates_fetched']} | "
            f"Stage 1 (Hybrid RRF): {timings['hybrid_rrf_ms']} ms | "
            f"Stage 2 (Cross-Encoder): {timings['rerank_ms']} ms | "
            f"Total: {timings['total_ms']} ms"
        )
        print("-" * 100)
        for res in output["results"]:
            preview = res["text"].replace("\n", " ")[:120]
            print(
                f"After #{res['rank_after']} <- Before #{res['rank_before']} "
                f"(change={res['rank_change']:+d}) | "
                f"rerank={res['rerank_score']:+.4f} | rrf={res['rrf_score']:.4f} | "
                f"{res['file_name']} (p.{res['page']} c.{res['chunk_number']})"
            )
            print(f"  {preview}...")
