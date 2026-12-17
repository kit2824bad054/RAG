"""FastAPI route handlers wrapping the ingestion, hybrid retrieval, trace, and SQLite services."""

import json
import time
from typing import Dict, List

from fastapi import APIRouter, File, HTTPException, UploadFile, status

from app.config import settings
from app.models.schemas import (
    CompareModeResult,
    CompareRequest,
    CompareResponse,
    DeleteDocumentResponse,
    DocumentChunkItem,
    DocumentChunksResponse,
    DocumentInfo,
    DocumentsListResponse,
    FeedbackRequest,
    FeedbackResponse,
    FeedbackSummary,
    HealthResponse,
    HistoryItem,
    HistoryResponse,
    MetricsResponse,
    SearchFilters,
    SearchMode,
    SearchRequest,
    SearchResponse,
    SearchResultItem,
    SearchSettingsOverride,
    SearchSettingsResponse,
    SearchTraceRequest,
    SearchTraceResponse,
    StatsResponse,
    TraceRerankedItem,
    TraceRRFItem,
    UploadResponse,
)
from app.services.chunker import chunk_bytes, load_and_chunk_directory
from app.services.embeddings import embedding_service
from app.services.qdrant_store import qdrant_store
from app.services.retrieval import (
    extract_matched_terms,
    hybrid_search_and_rerank,
    hybrid_search_trace,
    runtime_search_settings,
)
from app.services.storage_db import storage_db

router = APIRouter()


def _resolve_settings(override: SearchSettingsOverride | None) -> Dict[str, float | int]:
    """Merge active runtime defaults with any per-request setting overrides."""
    active = runtime_search_settings.get()
    if override is None:
        return active
    return {
        "prefetch_limit": (
            override.prefetch_limit
            if override.prefetch_limit is not None
            else active["prefetch_limit"]
        ),
        "rerank_depth": (
            override.rerank_depth
            if override.rerank_depth is not None
            else active["rerank_depth"]
        ),
        "rrf_k": override.rrf_k if override.rrf_k is not None else active["rrf_k"],
        "dense_weight": (
            override.dense_weight
            if override.dense_weight is not None
            else active["dense_weight"]
        ),
        "bm25_weight": (
            override.bm25_weight
            if override.bm25_weight is not None
            else active["bm25_weight"]
        ),
    }


def _to_result_items(
    raw_results: List[dict],
    mode: SearchMode,
    query: str,
) -> List[SearchResultItem]:
    """Normalize raw service output dictionaries into SearchResultItem models."""
    items: List[SearchResultItem] = []
    for row in raw_results:
        matched_terms = row.get("matched_terms")
        if matched_terms is None:
            matched_terms = extract_matched_terms(query, row.get("text", ""))

        if mode == "rerank":
            items.append(
                SearchResultItem(
                    rank=row["rank_after"],
                    chunk_id=row["chunk_id"],
                    document_id=row["document_id"],
                    file_name=row["file_name"],
                    page=row["page"],
                    chunk_number=row["chunk_number"],
                    token_count=row["token_count"],
                    text=row["text"],
                    score=row["rerank_score"],
                    matched_terms=matched_terms,
                    rrf_score=row["rrf_score"],
                    rerank_score=row["rerank_score"],
                    rank_before=row["rank_before"],
                    rank_after=row["rank_after"],
                    rank_change=row["rank_change"],
                )
            )
        else:
            items.append(
                SearchResultItem(
                    rank=row["rank"],
                    chunk_id=row["chunk_id"],
                    document_id=row["document_id"],
                    file_name=row["file_name"],
                    page=row["page"],
                    chunk_number=row["chunk_number"],
                    token_count=row["token_count"],
                    text=row["text"],
                    score=row["score"],
                    matched_terms=matched_terms,
                    rrf_score=row["score"] if mode == "hybrid" else None,
                    dense_rank=row.get("dense_rank"),
                    bm25_rank=row.get("bm25_rank"),
                )
            )
    return items


def _execute_mode_search(
    query: str,
    mode: SearchMode,
    limit: int,
    filters: SearchFilters | None,
    override: SearchSettingsOverride | None = None,
) -> CompareModeResult:
    """Dispatch a single search mode against the existing retrieval pipeline."""
    file_name = filters.file_name if filters else None
    document_id = filters.document_id if filters else None
    page = filters.page if filters else None
    eff = _resolve_settings(override)

    start = time.perf_counter()
    timings_ms: Dict[str, float] | None = None

    if mode == "dense":
        raw = qdrant_store.semantic_search(
            query=query,
            limit=limit,
            file_name=file_name,
            document_id=document_id,
            page=page,
        )
    elif mode == "bm25":
        raw = qdrant_store.bm25_search(
            query=query,
            limit=limit,
            file_name=file_name,
            document_id=document_id,
            page=page,
        )
    elif mode == "hybrid":
        raw = qdrant_store.hybrid_search(
            query=query,
            limit=limit,
            prefetch_limit=int(eff["prefetch_limit"]),
            file_name=file_name,
            document_id=document_id,
            page=page,
            rrf_k=int(eff["rrf_k"]),
            dense_weight=float(eff["dense_weight"]),
            bm25_weight=float(eff["bm25_weight"]),
        )
    elif mode == "rerank":
        output = hybrid_search_and_rerank(
            query=query,
            top_k=limit,
            prefetch_limit=int(eff["prefetch_limit"]),
            rrf_limit=int(eff["rerank_depth"]),
            file_name=file_name,
            document_id=document_id,
            page=page,
            rrf_k=int(eff["rrf_k"]),
            dense_weight=float(eff["dense_weight"]),
            bm25_weight=float(eff["bm25_weight"]),
        )
        raw = output["results"]
        timings_ms = output["timings_ms"]
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported search mode: {mode}",
        )

    latency_ms = round((time.perf_counter() - start) * 1000.0, 2)
    return CompareModeResult(
        mode=mode,
        latency_ms=latency_ms,
        timings_ms=timings_ms,
        results=_to_result_items(raw, mode, query),
    )


def _record_history_safe(
    query: str,
    mode: str,
    limit_value: int,
    results_count: int,
    latency_ms: float,
    filters: SearchFilters | None,
) -> None:
    """Persist search history without failing the search request on DB issues."""
    try:
        storage_db.record_search(
            query=query,
            mode=mode,
            limit_value=limit_value,
            results_count=results_count,
            latency_ms=latency_ms,
            filters=filters.model_dump(exclude_none=True) if filters else None,
        )
    except Exception:
        pass


@router.get("/health", response_model=HealthResponse, tags=["System"])
def health_check() -> HealthResponse:
    """Check Qdrant connectivity, collection status, and loaded FastEmbed models."""
    models_loaded = embedding_service.is_loaded()
    qdrant_connected = False
    collection_info: Dict[str, object] = {
        "collection_name": settings.QDRANT_COLLECTION_NAME,
        "exists": False,
        "points_count": 0,
    }

    try:
        collection_info = qdrant_store.get_collection_stats()
        qdrant_connected = True
    except Exception as exc:
        collection_info["error"] = str(exc)

    overall_status = "ok" if (qdrant_connected and models_loaded) else "degraded"
    return HealthResponse(
        status=overall_status,
        qdrant_connected=qdrant_connected,
        models_loaded=models_loaded,
        collection=collection_info,
        models={
            "dense": settings.DENSE_MODEL_NAME,
            "sparse": settings.SPARSE_MODEL_NAME,
            "reranker": settings.RERANKER_MODEL_NAME,
        },
    )


@router.get("/stats", response_model=StatsResponse, tags=["System"])
def get_stats() -> StatsResponse:
    """Return document count, chunk count, vector dimensions, and Qdrant collection status."""
    try:
        col_stats = qdrant_store.get_collection_stats()
        docs = qdrant_store.list_documents()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Could not fetch stats from Qdrant: {exc}",
        ) from exc

    status_str = (
        str(col_stats.get("status", "unknown"))
        if col_stats.get("exists")
        else "not_created"
    )
    return StatsResponse(
        collection_name=settings.QDRANT_COLLECTION_NAME,
        collection_status=status_str,
        documents_count=len(docs),
        chunks_count=int(col_stats.get("points_count", 0)),
        vectors={
            "dense": {
                "name": settings.DENSE_VECTOR_NAME,
                "size": settings.DENSE_VECTOR_SIZE,
                "distance": "Cosine",
                "model": settings.DENSE_MODEL_NAME,
            },
            "sparse": {
                "name": settings.SPARSE_VECTOR_NAME,
                "type": "sparse",
                "modifier": "IDF",
                "model": settings.SPARSE_MODEL_NAME,
            },
        },
        reranker_model=settings.RERANKER_MODEL_NAME,
    )


@router.post("/upload", response_model=UploadResponse, tags=["Ingestion"])
async def upload_document(file: UploadFile = File(...)) -> UploadResponse:
    """Upload a PDF, TXT, or MD file, chunk it, and index both dense & BM25 vectors."""
    if not file.filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file must have a valid filename.",
        )

    content = await file.read()
    try:
        chunks = chunk_bytes(file.filename, content)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    if not chunks:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"No chunks were produced from '{file.filename}'.",
        )

    try:
        indexed_count = qdrant_store.index_chunks(chunks)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Failed to index chunks in Qdrant: {exc}",
        ) from exc

    pages = {chunk.page for chunk in chunks}
    total_tokens = sum(chunk.token_count for chunk in chunks)
    first = chunks[0]

    return UploadResponse(
        document_id=first.document_id,
        file_name=first.file_name,
        chunks_indexed=indexed_count,
        page_count=len(pages),
        total_tokens=total_tokens,
        message=f"Indexed '{first.file_name}' ({indexed_count} chunks) successfully.",
    )


@router.post("/samples/load", tags=["Ingestion"])
def load_sample_documents() -> Dict[str, object]:
    """Load and index the bundled sample documents from data/sample_docs/."""
    try:
        chunks = load_and_chunk_directory(settings.SAMPLE_DOCS_DIR)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Could not read sample documents: {exc}",
        ) from exc

    if not chunks:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No sample documents found.",
        )

    try:
        indexed_count = qdrant_store.index_chunks(chunks)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Could not store sample documents: {exc}",
        ) from exc

    file_names = sorted({chunk.file_name for chunk in chunks})
    return {
        "documents_loaded": len(file_names),
        "sections_indexed": indexed_count,
        "file_names": file_names,
        "message": f"Loaded {len(file_names)} sample files ({indexed_count} sections).",
    }


@router.post("/search", response_model=SearchResponse, tags=["Retrieval"])
def search_documents(payload: SearchRequest) -> SearchResponse:
    """Search indexed documents using dense, bm25, hybrid (RRF), or rerank mode."""
    try:
        mode_result = _execute_mode_search(
            query=payload.query,
            mode=payload.mode,
            limit=payload.limit,
            filters=payload.filters,
            override=payload.settings,
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Search failed: {exc}",
        ) from exc

    _record_history_safe(
        query=payload.query,
        mode=payload.mode,
        limit_value=payload.limit,
        results_count=len(mode_result.results),
        latency_ms=mode_result.latency_ms,
        filters=payload.filters,
    )

    return SearchResponse(
        query=payload.query,
        mode=payload.mode,
        limit=payload.limit,
        latency_ms=mode_result.latency_ms,
        timings_ms=mode_result.timings_ms,
        results=mode_result.results,
    )


@router.post("/search/trace", response_model=SearchTraceResponse, tags=["Retrieval"])
def trace_search(payload: SearchTraceRequest) -> SearchTraceResponse:
    """Run all 4 pipeline stages and return dense, BM25, RRF, and re-ranked traces."""
    eff = _resolve_settings(payload.settings)
    filters = payload.filters

    try:
        trace = hybrid_search_trace(
            query=payload.query,
            top_k=payload.limit,
            prefetch_limit=int(eff["prefetch_limit"]),
            rerank_depth=int(eff["rerank_depth"]),
            rrf_k=int(eff["rrf_k"]),
            dense_weight=float(eff["dense_weight"]),
            bm25_weight=float(eff["bm25_weight"]),
            file_name=filters.file_name if filters else None,
            document_id=filters.document_id if filters else None,
            page=filters.page if filters else None,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Trace search failed: {exc}",
        ) from exc

    _record_history_safe(
        query=payload.query,
        mode="trace",
        limit_value=payload.limit,
        results_count=len(trace["reranked_results"]),
        latency_ms=trace["stage_latencies_ms"]["total_ms"],
        filters=filters,
    )

    return SearchTraceResponse(
        query=trace["query"],
        limit=trace["limit"],
        applied_settings=SearchSettingsResponse(**trace["applied_settings"]),
        stage_latencies_ms=trace["stage_latencies_ms"],
        dense_results=_to_result_items(trace["dense_results"], "dense", trace["query"]),
        bm25_results=_to_result_items(trace["bm25_results"], "bm25", trace["query"]),
        rrf_results=[TraceRRFItem(**item) for item in trace["rrf_results"]],
        reranked_results=[
            TraceRerankedItem(**item) for item in trace["reranked_results"]
        ],
    )


@router.get("/search/settings", response_model=SearchSettingsResponse, tags=["Retrieval"])
def get_search_settings() -> SearchSettingsResponse:
    """Return the active default retrieval settings."""
    return SearchSettingsResponse(**runtime_search_settings.get())


@router.post("/search/settings", response_model=SearchSettingsResponse, tags=["Retrieval"])
def update_search_settings(payload: SearchSettingsOverride) -> SearchSettingsResponse:
    """Update default prefetch_limit, rerank_depth, rrf_k, or fusion weights."""
    updated = runtime_search_settings.update(**payload.model_dump(exclude_none=True))
    return SearchSettingsResponse(**updated)


@router.post("/compare", response_model=CompareResponse, tags=["Retrieval"])
def compare_search_modes(payload: CompareRequest) -> CompareResponse:
    """Run all 4 retrieval modes side by side and report per-mode latency."""
    modes: tuple[SearchMode, ...] = ("dense", "bm25", "hybrid", "rerank")
    comparisons: Dict[SearchMode, CompareModeResult] = {}

    total_start = time.perf_counter()
    try:
        for mode in modes:
            comparisons[mode] = _execute_mode_search(
                query=payload.query,
                mode=mode,
                limit=payload.limit,
                filters=payload.filters,
                override=payload.settings,
            )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Comparison search failed: {exc}",
        ) from exc

    total_latency_ms = round((time.perf_counter() - total_start) * 1000.0, 2)
    _record_history_safe(
        query=payload.query,
        mode="compare",
        limit_value=payload.limit,
        results_count=len(comparisons["rerank"].results),
        latency_ms=total_latency_ms,
        filters=payload.filters,
    )

    return CompareResponse(
        query=payload.query,
        limit=payload.limit,
        total_latency_ms=total_latency_ms,
        comparisons=comparisons,
    )


@router.get("/documents", response_model=DocumentsListResponse, tags=["Documents"])
def get_documents() -> DocumentsListResponse:
    """List all indexed documents and their chunk/page counts from Qdrant."""
    try:
        raw_docs = qdrant_store.list_documents()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Could not fetch documents from Qdrant: {exc}",
        ) from exc

    docs = [DocumentInfo(**doc) for doc in raw_docs]
    total_chunks = sum(doc.chunk_count for doc in docs)
    return DocumentsListResponse(
        collection_name=settings.QDRANT_COLLECTION_NAME,
        total_documents=len(docs),
        total_chunks=total_chunks,
        documents=docs,
    )


@router.get(
    "/documents/{document_id}/chunks",
    response_model=DocumentChunksResponse,
    tags=["Documents"],
)
def get_document_chunks(document_id: str) -> DocumentChunksResponse:
    """List all stored chunks for a single document_id along with page numbers."""
    try:
        raw_chunks = qdrant_store.get_document_chunks(document_id)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Could not fetch chunks from Qdrant: {exc}",
        ) from exc

    if not raw_chunks:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Document '{document_id}' was not found.",
        )

    chunks = [
        DocumentChunkItem(
            chunk_id=c["chunk_id"],
            chunk_number=c["chunk_number"],
            page=c["page"],
            token_count=c["token_count"],
            char_count=c["char_count"],
            text=c["text"],
        )
        for c in raw_chunks
    ]
    return DocumentChunksResponse(
        document_id=document_id,
        file_name=raw_chunks[0]["file_name"],
        total_chunks=len(chunks),
        chunks=chunks,
    )


@router.delete(
    "/documents/{document_id}",
    response_model=DeleteDocumentResponse,
    tags=["Documents"],
)
def delete_document(document_id: str) -> DeleteDocumentResponse:
    """Delete all chunks belonging to a given document_id from Qdrant."""
    try:
        deleted = qdrant_store.delete_document(document_id)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Could not delete document from Qdrant: {exc}",
        ) from exc

    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Document '{document_id}' was not found.",
        )

    return DeleteDocumentResponse(
        document_id=document_id,
        deleted=True,
        message=f"Deleted document '{document_id}' and all its chunks.",
    )


@router.post("/feedback", response_model=FeedbackResponse, tags=["Feedback & History"])
def submit_feedback(payload: FeedbackRequest) -> FeedbackResponse:
    """Store thumbs up ('up') or thumbs down ('down') feedback in SQLite."""
    try:
        record = storage_db.add_feedback(
            query=payload.query,
            chunk_id=payload.chunk_id,
            label=payload.label,
            mode=payload.mode,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to store feedback: {exc}",
        ) from exc

    return FeedbackResponse(
        **record,
        message=f"Recorded '{payload.label}' feedback for chunk '{payload.chunk_id}'.",
    )


@router.get("/history", response_model=HistoryResponse, tags=["Feedback & History"])
def get_search_history() -> HistoryResponse:
    """Return the last 50 search queries and feedback summary from SQLite."""
    try:
        rows = storage_db.get_history(limit=50)
        total_searches = storage_db.get_total_searches()
        fb_summary = storage_db.get_feedback_summary()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to read search history: {exc}",
        ) from exc

    items = [HistoryItem(**row) for row in rows]
    return HistoryResponse(
        total=len(items),
        total_searches=total_searches,
        items=items,
        feedback_summary=FeedbackSummary(**fb_summary),
    )


@router.get("/metrics", response_model=MetricsResponse, tags=["Evaluation"])
def get_evaluation_metrics() -> MetricsResponse:
    """Return the saved BEIR SciFact evaluation report from Phase 7."""
    report_path = settings.DATA_DIR / "beir" / "scifact_results.json"
    if not report_path.exists():
        return MetricsResponse(
            available=False,
            message="No Phase 7 evaluation report found yet. Run 'python evaluate_scifact.py' first.",
            report=None,
        )

    try:
        data = json.loads(report_path.read_text(encoding="utf-8"))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to read evaluation metrics file: {exc}",
        ) from exc

    return MetricsResponse(
        available=True,
        message="Loaded saved BEIR SciFact evaluation results.",
        report=data,
    )
