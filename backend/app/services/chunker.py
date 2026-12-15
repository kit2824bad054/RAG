"""Document extraction (PDF, TXT, MD), text cleaning, and token-based overlapping chunker."""

from dataclasses import dataclass
import hashlib
import io
from pathlib import Path
import re
from typing import Any, Dict, List
import uuid

from pypdf import PdfReader

from app.config import settings

# Matches word tokens and standalone punctuation tokens with exact character spans
_TOKEN_PATTERN = re.compile(r"\w+|[^\w\s]")


@dataclass(frozen=True)
class PageContent:
    """Cleaned text belonging to a specific 1-indexed page of a document."""

    page: int
    text: str


@dataclass(frozen=True)
class TextChunk:
    """Represents a single chunk of text with stable ID and retrieval metadata."""

    chunk_id: str
    document_id: str
    file_name: str
    page: int
    chunk_number: int
    text: str
    token_count: int
    char_count: int

    def to_payload(self) -> Dict[str, Any]:
        """Serialize chunk text and metadata for Qdrant payload storage."""
        return {
            "chunk_id": self.chunk_id,
            "document_id": self.document_id,
            "file_name": self.file_name,
            "page": self.page,
            "chunk_number": self.chunk_number,
            "text": self.text,
            "token_count": self.token_count,
            "char_count": self.char_count,
        }


def build_document_id(file_name: str) -> str:
    """Create a deterministic document ID from the file name so re-uploads stay stable."""
    clean_name = Path(file_name).name
    digest = hashlib.sha256(clean_name.encode("utf-8")).hexdigest()[:16]
    return f"doc_{digest}"


def build_chunk_id(document_id: str, chunk_number: int) -> str:
    """Create a deterministic UUID string suitable as a Qdrant point ID."""
    return str(uuid.uuid5(uuid.NAMESPACE_DNS, f"{document_id}:{chunk_number}"))


def clean_text(text: str) -> str:
    """Clean extracted text while preserving paragraph structure."""
    # Remove null bytes and control characters except newline and tab
    cleaned = text.replace("\x00", "")
    cleaned = re.sub(r"[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]", "", cleaned)

    # Normalize line endings
    cleaned = cleaned.replace("\r\n", "\n").replace("\r", "\n")

    # Fix hyphenated words split across PDF lines (e.g., "embed-\ndings" -> "embeddings")
    cleaned = re.sub(r"([a-z])-\n([a-z])", r"\1\2", cleaned)

    # Collapse repeated spaces/tabs inside lines and strip trailing spaces
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in cleaned.split("\n")]
    joined = "\n".join(lines)

    # Collapse 3+ consecutive newlines to a single blank line
    joined = re.sub(r"\n{3,}", "\n\n", joined)
    return joined.strip()


def extract_pages_from_bytes(filename: str, content: bytes) -> List[PageContent]:
    """Extract cleaned, page-labeled text from .pdf, .txt, or .md bytes."""
    if not content:
        raise ValueError(f"File '{filename}' is empty.")

    max_bytes = settings.MAX_FILE_SIZE_MB * 1024 * 1024
    if len(content) > max_bytes:
        raise ValueError(
            f"File '{filename}' exceeds the {settings.MAX_FILE_SIZE_MB} MB limit."
        )

    suffix = Path(filename).suffix.lower()
    if suffix not in settings.ALLOWED_EXTENSIONS:
        allowed = ", ".join(settings.ALLOWED_EXTENSIONS)
        raise ValueError(f"Unsupported file type '{suffix}'. Allowed: {allowed}")

    if suffix in {".txt", ".md"}:
        try:
            raw_text = content.decode("utf-8")
        except UnicodeDecodeError:
            raw_text = content.decode("latin-1")
        cleaned = clean_text(raw_text)
        if not cleaned:
            raise ValueError(f"File '{filename}' contains no readable text.")
        return [PageContent(page=1, text=cleaned)]

    # PDF extraction preserves page numbers (1-indexed)
    reader = PdfReader(io.BytesIO(content))
    pages: List[PageContent] = []
    for page_idx, page in enumerate(reader.pages, start=1):
        raw_page = page.extract_text() or ""
        cleaned_page = clean_text(raw_page)
        if cleaned_page:
            pages.append(PageContent(page=page_idx, text=cleaned_page))

    if not pages:
        raise ValueError(f"No extractable text found in PDF '{filename}'.")
    return pages


def extract_pages_from_file(file_path: Path) -> List[PageContent]:
    """Read a local file from disk and return its cleaned pages."""
    if not file_path.exists() or not file_path.is_file():
        raise FileNotFoundError(f"File not found: {file_path}")
    return extract_pages_from_bytes(file_path.name, file_path.read_bytes())


def count_tokens(text: str) -> int:
    """Count word and punctuation tokens in a text string."""
    return len(_TOKEN_PATTERN.findall(text))


def _snap_end_to_sentence(
    token_matches: List[re.Match[str]],
    start_tok: int,
    tentative_end_tok: int,
    max_lookback: int = 35,
) -> int:
    """Snap chunk end backward slightly to a sentence boundary if one is nearby."""
    min_end = max(start_tok + 1, tentative_end_tok - max_lookback)
    for idx in range(tentative_end_tok - 1, min_end - 1, -1):
        if token_matches[idx].group() in {".", "!", "?"}:
            return idx + 1
    return tentative_end_tok


def chunk_pages(
    pages: List[PageContent],
    file_name: str,
    document_id: str | None = None,
    chunk_size_tokens: int = settings.CHUNK_SIZE_TOKENS,
    chunk_overlap_tokens: int = settings.CHUNK_OVERLAP_TOKENS,
) -> List[TextChunk]:
    """Split extracted pages into ~300-token overlapping chunks with stable metadata."""
    if chunk_size_tokens <= 0:
        raise ValueError("chunk_size_tokens must be positive.")
    if chunk_overlap_tokens < 0 or chunk_overlap_tokens >= chunk_size_tokens:
        raise ValueError(
            "chunk_overlap_tokens must be >= 0 and less than chunk_size_tokens."
        )

    clean_name = Path(file_name).name
    doc_id = document_id or build_document_id(clean_name)
    chunks: List[TextChunk] = []
    chunk_number = 0

    for page_item in pages:
        token_matches = list(_TOKEN_PATTERN.finditer(page_item.text))
        total_tokens = len(token_matches)
        if total_tokens == 0:
            continue

        start_tok = 0
        page_has_chunk = False

        while start_tok < total_tokens:
            tentative_end = min(start_tok + chunk_size_tokens, total_tokens)
            if tentative_end < total_tokens:
                end_tok = _snap_end_to_sentence(token_matches, start_tok, tentative_end)
            else:
                end_tok = tentative_end

            char_start = token_matches[start_tok].start()
            char_end = token_matches[end_tok - 1].end()
            piece = page_item.text[char_start:char_end].strip()
            tok_count = end_tok - start_tok

            if tok_count >= settings.MIN_CHUNK_TOKENS or not page_has_chunk:
                chunks.append(
                    TextChunk(
                        chunk_id=build_chunk_id(doc_id, chunk_number),
                        document_id=doc_id,
                        file_name=clean_name,
                        page=page_item.page,
                        chunk_number=chunk_number,
                        text=piece,
                        token_count=tok_count,
                        char_count=len(piece),
                    )
                )
                chunk_number += 1
                page_has_chunk = True

            if end_tok >= total_tokens:
                break

            next_start = end_tok - chunk_overlap_tokens
            start_tok = next_start if next_start > start_tok else end_tok

    return chunks


def chunk_bytes(filename: str, content: bytes) -> List[TextChunk]:
    """Extract, clean, and chunk an uploaded file's bytes."""
    pages = extract_pages_from_bytes(filename, content)
    return chunk_pages(pages=pages, file_name=filename)


def chunk_file(file_path: Path) -> List[TextChunk]:
    """Extract, clean, and chunk a local PDF, TXT, or MD file."""
    pages = extract_pages_from_file(file_path)
    return chunk_pages(pages=pages, file_name=file_path.name)


def load_and_chunk_directory(directory: Path) -> List[TextChunk]:
    """Load and chunk all supported files inside a directory (sorted by file name)."""
    if not directory.exists() or not directory.is_dir():
        raise FileNotFoundError(f"Directory not found: {directory}")

    all_chunks: List[TextChunk] = []
    files = sorted(
        p
        for p in directory.iterdir()
        if p.is_file() and p.suffix.lower() in settings.ALLOWED_EXTENSIONS
    )
    for file_path in files:
        all_chunks.extend(chunk_file(file_path))
    return all_chunks


def summarize_chunks(chunks: List[TextChunk]) -> Dict[str, Any]:
    """Compute summary statistics across a list of TextChunk objects."""
    if not chunks:
        return {
            "total_files": 0,
            "total_chunks": 0,
            "min_tokens": 0,
            "avg_tokens": 0.0,
            "max_tokens": 0,
            "chunks_per_file": {},
        }

    token_counts = [c.token_count for c in chunks]
    per_file: Dict[str, int] = {}
    for c in chunks:
        per_file[c.file_name] = per_file.get(c.file_name, 0) + 1

    return {
        "total_files": len(per_file),
        "total_chunks": len(chunks),
        "min_tokens": min(token_counts),
        "avg_tokens": round(sum(token_counts) / len(token_counts), 1),
        "max_tokens": max(token_counts),
        "chunks_per_file": per_file,
    }


if __name__ == "__main__":
    sample_chunks = load_and_chunk_directory(settings.SAMPLE_DOCS_DIR)
    stats = summarize_chunks(sample_chunks)

    print("=== Phase 2 Ingestion: Chunk Statistics ===")
    print(f"Source directory : {settings.SAMPLE_DOCS_DIR}")
    print(f"Total files      : {stats['total_files']}")
    print(f"Total chunks     : {stats['total_chunks']}")
    print(
        f"Tokens per chunk : min={stats['min_tokens']}, "
        f"avg={stats['avg_tokens']}, max={stats['max_tokens']}"
    )
    print(f"Chunks per file  : {stats['chunks_per_file']}")
    print()

    print("=== 3 Sample Chunks ===")
    for sample in sample_chunks[:3]:
        preview = sample.text.replace("\n", " ")[:180]
        print(
            f"- chunk_id={sample.chunk_id} | document_id={sample.document_id} | "
            f"file={sample.file_name} | page={sample.page} | "
            f"chunk_number={sample.chunk_number} | tokens={sample.token_count}"
        )
        print(f"  text: {preview}...")
