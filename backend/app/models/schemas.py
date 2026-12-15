"""Pydantic request and response schemas for the FastAPI backend."""

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator


SearchMode = Literal["dense", "bm25", "hybrid", "rerank"]


class SearchFilters(BaseModel):
    """Optional metadata filters applied to retrieval queries."""

    file_name: Optional[str] = Field(default=None, description="Exact source file name.")
    document_id: Optional[str] = Field(default=None, description="Exact document ID.")
    page: Optional[int] = Field(default=None, ge=1, description="1-indexed page number.")


class SearchRequest(BaseModel):
    """Request body for POST /search."""

    query: str = Field(..., min_length=1, max_length=1000)
    mode: SearchMode = Field(default="rerank")
    limit: int = Field(default=5, ge=1, le=20)
    filters: Optional[SearchFilters] = None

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
    rrf_score: Optional[float] = None
    rerank_score: Optional[float] = None
    rank_before: Optional[int] = None
    rank_after: Optional[int] = None
    rank_change: Optional[int] = None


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


class DocumentsListResponse(BaseModel):
    """Response body for GET /documents."""

    collection_name: str
    total_documents: int
    total_chunks: int
    documents: List[DocumentInfo]


class DeleteDocumentResponse(BaseModel):
    """Response body for DELETE /documents/{document_id}."""

    document_id: str
    deleted: bool
    message: str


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
