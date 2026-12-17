"""Pydantic request and response schemas for the FastAPI backend."""

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator


SearchMode = Literal["dense", "bm25", "hybrid", "rerank"]
FeedbackLabel = Literal["up", "down"]


class SearchFilters(BaseModel):
    """Optional metadata filters applied to retrieval queries."""

    file_name: Optional[str] = Field(default=None, description="Exact source file name.")
    document_id: Optional[str] = Field(default=None, description="Exact document ID.")
    page: Optional[int] = Field(default=None, ge=1, description="1-indexed page number.")


class SearchSettingsOverride(BaseModel):
    """Optional per-request retrieval & fusion hyperparameter overrides."""

    prefetch_limit: Optional[int] = Field(default=None, ge=1, le=200)
    rerank_depth: Optional[int] = Field(default=None, ge=1, le=100)
    rrf_k: Optional[int] = Field(default=None, ge=1, le=200)
    dense_weight: Optional[float] = Field(default=None, ge=0.0, le=10.0)
    bm25_weight: Optional[float] = Field(default=None, ge=0.0, le=10.0)


class SearchSettingsResponse(BaseModel):
    """Active default search settings returned by POST /search/settings."""

    prefetch_limit: int
    rerank_depth: int
    rrf_k: int
    dense_weight: float
    bm25_weight: float


class SearchRequest(BaseModel):
    """Request body for POST /search."""

    query: str = Field(..., min_length=1, max_length=1000)
    mode: SearchMode = Field(default="rerank")
    limit: int = Field(default=5, ge=1, le=20)
    filters: Optional[SearchFilters] = None
    settings: Optional[SearchSettingsOverride] = None

    @field_validator("query")
    @classmethod
    def validate_non_blank_query(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Query must not be empty or whitespace only.")
        return cleaned


class CompareRequest(BaseModel):
    """Request body for POST /compare."""

    query: str = Field(..., min_length=1, max_length=1000)
    limit: int = Field(default=5, ge=1, le=20)
    filters: Optional[SearchFilters] = None
    settings: Optional[SearchSettingsOverride] = None

    @field_validator("query")
    @classmethod
    def validate_non_blank_query(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Query must not be empty or whitespace only.")
        return cleaned


class SearchTraceRequest(BaseModel):
    """Request body for POST /search/trace."""

    query: str = Field(..., min_length=1, max_length=1000)
    limit: int = Field(default=5, ge=1, le=20)
    filters: Optional[SearchFilters] = None
    settings: Optional[SearchSettingsOverride] = None

    @field_validator("query")
    @classmethod
    def validate_non_blank_query(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Query must not be empty or whitespace only.")
        return cleaned


class SearchResultItem(BaseModel):
    """Unified search result schema across dense, bm25, hybrid, and rerank modes."""

    rank: int
    chunk_id: str
    document_id: str
    file_name: str
    page: int
    chunk_number: int
    token_count: int
    text: str
    score: float
    matched_terms: List[str] = Field(default_factory=list)
    rrf_score: Optional[float] = None
    rerank_score: Optional[float] = None
    rank_before: Optional[int] = None
    rank_after: Optional[int] = None
    rank_change: Optional[int] = None
    dense_rank: Optional[int] = None
    bm25_rank: Optional[int] = None


class TraceRRFItem(BaseModel):
    """One candidate in the RRF stage of POST /search/trace showing source ranks."""

    rrf_rank: int
    rrf_score: float
    dense_rank: Optional[int] = None
    bm25_rank: Optional[int] = None
    chunk_id: str
    document_id: str
    file_name: str
    page: int
    chunk_number: int
    token_count: int
    text: str
    matched_terms: List[str] = Field(default_factory=list)


class TraceRerankedItem(BaseModel):
    """One final re-ranked result in POST /search/trace with old -> new rank change."""

    new_rank: int
    old_rank: int
    rank_change: int
    rerank_score: float
    rrf_score: float
    dense_rank: Optional[int] = None
    bm25_rank: Optional[int] = None
    chunk_id: str
    document_id: str
    file_name: str
    page: int
    chunk_number: int
    token_count: int
    text: str
    matched_terms: List[str] = Field(default_factory=list)


class SearchTraceResponse(BaseModel):
    """Full stage-by-stage trace response for POST /search/trace."""

    query: str
    limit: int
    applied_settings: SearchSettingsResponse
    stage_latencies_ms: Dict[str, float]
    dense_results: List[SearchResultItem]
    bm25_results: List[SearchResultItem]
    rrf_results: List[TraceRRFItem]
    reranked_results: List[TraceRerankedItem]


class SearchResponse(BaseModel):
    """Response body for POST /search."""

    query: str
    mode: SearchMode
    limit: int
    latency_ms: float
    timings_ms: Optional[Dict[str, float]] = None
    results: List[SearchResultItem]


class CompareModeResult(BaseModel):
    """Results and latency for a single mode inside POST /compare."""

    mode: SearchMode
    latency_ms: float
    timings_ms: Optional[Dict[str, float]] = None
    results: List[SearchResultItem]


class CompareResponse(BaseModel):
    """Response body for POST /compare containing all 4 retrieval modes side by side."""

    query: str
    limit: int
    total_latency_ms: float
    comparisons: Dict[SearchMode, CompareModeResult]


class UploadResponse(BaseModel):
    """Response body for POST /upload."""

    document_id: str
    file_name: str
    chunks_indexed: int
    page_count: int
    total_tokens: int
    message: str


class DocumentInfo(BaseModel):
    """Metadata summary for one indexed document."""

    document_id: str
    file_name: str
    chunk_count: int
    page_count: int
    total_tokens: int
    uploaded_at: Optional[str] = None


class DocumentsListResponse(BaseModel):
    """Response body for GET /documents."""

    collection_name: str
    total_documents: int
    total_chunks: int
    documents: List[DocumentInfo]


class DocumentChunkItem(BaseModel):
    """Single chunk belonging to a document for GET /documents/{id}/chunks."""

    chunk_id: str
    chunk_number: int
    page: int
    token_count: int
    char_count: int
    text: str


class DocumentChunksResponse(BaseModel):
    """Response body for GET /documents/{id}/chunks."""

    document_id: str
    file_name: str
    total_chunks: int
    chunks: List[DocumentChunkItem]


class DeleteDocumentResponse(BaseModel):
    """Response body for DELETE /documents/{document_id}."""

    document_id: str
    deleted: bool
    message: str


class StatsResponse(BaseModel):
    """Response body for GET /stats."""

    collection_name: str
    collection_status: str
    documents_count: int
    chunks_count: int
    vectors: Dict[str, Any]
    reranker_model: str


class FeedbackRequest(BaseModel):
    """Request body for POST /feedback."""

    query: str = Field(..., min_length=1, max_length=1000)
    chunk_id: str = Field(..., min_length=1, max_length=200)
    label: FeedbackLabel
    mode: Optional[str] = Field(default=None, max_length=32)

    @field_validator("query", "chunk_id")
    @classmethod
    def validate_non_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field must not be empty.")
        return cleaned


class FeedbackResponse(BaseModel):
    """Response body for POST /feedback."""

    id: int
    query: str
    chunk_id: str
    label: FeedbackLabel
    mode: str
    created_at: str
    message: str


class FeedbackModeSummary(BaseModel):
    """Aggregated feedback metrics for a single retrieval mode."""

    mode: str
    total: int
    up: int
    down: int
    up_rate: float


class FeedbackSummary(BaseModel):
    """Aggregated feedback summary returned alongside search history."""

    total_feedback: int
    total_up: int
    total_down: int
    overall_up_rate: float
    by_mode: List[FeedbackModeSummary]


class HistoryItem(BaseModel):
    """Single search history entry returned by GET /history."""

    id: int
    query: str
    mode: str
    limit: int
    results_count: int
    latency_ms: float
    filters: Optional[Dict[str, Any]] = None
    created_at: str


class HistoryResponse(BaseModel):
    """Response body for GET /history."""

    total: int
    total_searches: int
    items: List[HistoryItem]
    feedback_summary: FeedbackSummary


class MetricsResponse(BaseModel):
    """Response body for GET /metrics wrapping Phase 7 BEIR SciFact evaluation JSON."""

    available: bool
    message: str
    report: Optional[Dict[str, Any]] = None


class HealthResponse(BaseModel):
    """Response body for GET /health."""

    status: Literal["ok", "degraded"]
    qdrant_connected: bool
    models_loaded: bool
    collection: Dict[str, Any]
    models: Dict[str, str]
