"""Phase 4 comparison script: prints Dense Semantic Search vs Sparse BM25 Search side by side."""

import sys
from pathlib import Path
from typing import Any, Dict, List

# Allow importing `app.*` from backend/ when running from the project root
BACKEND_DIR = Path(__file__).resolve().parent / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import settings
from app.services.chunker import load_and_chunk_directory
from app.services.qdrant_store import qdrant_store


def _format_cell(hit: Dict[str, Any] | None, col_width: int) -> List[str]:
    """Format a single search hit into fixed-width lines for side-by-side display."""
    if hit is None:
        return ["(no result)".ljust(col_width), "".ljust(col_width)]

    header = (
        f"#{hit['rank']} [{hit['score']:.4f}] "
        f"{hit['file_name']} (p.{hit['page']} c.{hit['chunk_number']})"
    )
    snippet = hit["text"].replace("\n", " ").strip()
    if len(header) > col_width:
        header = header[: col_width - 3] + "..."
    if len(snippet) > col_width:
        snippet = snippet[: col_width - 3] + "..."

    return [header.ljust(col_width), snippet.ljust(col_width)]


def print_side_by_side(
    query: str,
    label: str,
    semantic_hits: List[Dict[str, Any]],
    bm25_hits: List[Dict[str, Any]],
    limit: int = 3,
    col_width: int = 50,
) -> None:
    """Print Semantic (dense) and BM25 (sparse) search results side by side."""
    total_width = col_width * 2 + 3
    print("=" * total_width)
    print(f"CASE : {label}")
    print(f"QUERY: {query}")
    print("-" * total_width)
    print(f"{'SEMANTIC SEARCH (dense)':<{col_width}} | {'BM25 SEARCH (bm25)':<{col_width}}")
    print("-" * total_width)

    for idx in range(limit):
        sem_hit = semantic_hits[idx] if idx < len(semantic_hits) else None
        bm25_hit = bm25_hits[idx] if idx < len(bm25_hits) else None

        sem_lines = _format_cell(sem_hit, col_width)
        bm25_lines = _format_cell(bm25_hit, col_width)

        for left_line, right_line in zip(sem_lines, bm25_lines):
            print(f"{left_line} | {right_line}")
        print("-" * total_width)
    print()


def ensure_sample_data_indexed() -> None:
    """Ensure sample documents are indexed before running the comparison."""
    stats = qdrant_store.get_collection_stats()
    if not stats["exists"] or stats["points_count"] == 0:
        print("Collection empty or missing. Indexing sample_docs/ first...")
        chunks = load_and_chunk_directory(settings.SAMPLE_DOCS_DIR)
        indexed = qdrant_store.index_chunks(chunks)
        print(f"Indexed {indexed} chunks into '{settings.QDRANT_COLLECTION_NAME}'.\n")


def main() -> None:
    """Compare Semantic vs BM25 across paraphrase queries and exact code/name queries."""
    ensure_sample_data_indexed()

    test_cases = [
        (
            "Semantic Wins (Paraphrase / Synonyms)",
            "sentences expressing identical concepts using different vocabulary",
        ),
        (
            "Semantic Wins (Conceptual Question)",
            "why is adding raw similarity and keyword numbers directly a bad idea",
        ),
        (
            "BM25 Wins (Exact Error Code)",
            "ERR_CONNECTION_REFUSED",
        ),
        (
            "BM25 Wins (Exact Model Name)",
            "Xenova/ms-marco-MiniLM-L-6-v2",
        ),
    ]

    for label, query in test_cases:
        semantic_hits = qdrant_store.semantic_search(query, limit=3)
        bm25_hits = qdrant_store.bm25_search(query, limit=3)
        print_side_by_side(
            query=query,
            label=label,
            semantic_hits=semantic_hits,
            bm25_hits=bm25_hits,
            limit=3,
        )


if __name__ == "__main__":
    main()
