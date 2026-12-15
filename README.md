# Hybrid Retrieval System: Semantic Search + BM25 + RRF + Cross-Encoder Re-Ranking

A full-stack **Hybrid Retrieval (RAG) System** built with **React (Vite + Tailwind CSS)**, **FastAPI**, **FastEmbed**, and **Qdrant**. It combines dense semantic embeddings with sparse BM25 lexical search inside Qdrant using **Reciprocal Rank Fusion (RRF)** via the modern `query_points` API, followed by **Cross-Encoder re-ranking** for high-precision top results on CPU.

---

## Architecture

```text
React (Vite + Tailwind) Frontend  ──HTTP/JSON──▶  FastAPI Backend  ──REST/gRPC──▶  Qdrant (Docker)
      http://localhost:5173                      http://localhost:8000             http://localhost:6333
```

### Retrieval Pipeline

```text
Documents (.pdf, .txt, .md)
   │
   ▼
Text Cleaning & ~300-Token Chunking (50-token overlap, deterministic IDs & page metadata)
   │
   ▼
Dual Vectorization (CPU-friendly via FastEmbed)
   ├── Dense Vector : BAAI/bge-small-en-v1.5 (384-dim, Cosine)
   └── Sparse Vector: Qdrant/bm25 (stored in Qdrant with Modifier.IDF)
   │
   ▼
Qdrant Collection (query_points)
   ├── Prefetch 1: "dense" (top 50 candidates, optional metadata filter)
   └── Prefetch 2: "bm25"  (top 50 candidates, optional metadata filter)
   │
   ▼
Reciprocal Rank Fusion (RRF) ──▶ Top 30 Candidates
   │
   ▼
Cross-Encoder Re-Ranking (Xenova/ms-marco-MiniLM-L-6-v2)
   │
   ▼
Top 5 Final Results (with rank before/after, RRF score, cross-encoder score, and stage timings)
```

---

## Models (CPU-Friendly via FastEmbed)

| Role | Model | Details |
| :--- | :--- | :--- |
| **Dense Embeddings** | `BAAI/bge-small-en-v1.5` | 384-dim vectors, Cosine distance, captures synonyms and paraphrases |
| **Sparse Lexical Search** | `Qdrant/bm25` | Token weights paired with Qdrant `Modifier.IDF` for exact codes/names |
| **Cross-Encoder Re-Ranker** | `Xenova/ms-marco-MiniLM-L-6-v2` | Joint `(query, chunk)` attention scoring via `TextCrossEncoder` |

---

## Project Structure

```text
Rag project/
├── .gitignore
├── README.md
├── check_setup.py                         # Verifies Qdrant connection and loads all 3 models
├── compare.py                             # Prints Dense vs BM25 results side by side
├── evaluate_scifact.py                    # BEIR SciFact validation tuning + test evaluation + chart
├── docker-compose.yml                     # Orchestrates Qdrant + FastAPI backend with persistent volumes
│
├── data/
│   └── sample_docs/                       # Sample documents for ingestion and retrieval testing
│       ├── hybrid_search_guide.md
│       ├── machine_learning_basics.txt
│       └── vector_databases.txt
│
├── backend/
│   ├── Dockerfile                         # Python 3.11-slim FastAPI container image
│   ├── requirements.txt                   # FastAPI, qdrant-client, fastembed, pypdf, matplotlib, etc.
│   └── app/
│       ├── __init__.py
│       ├── main.py                        # FastAPI entry point, lifespan model loading, CORS setup
│       ├── config.py                      # Central Pydantic Settings (models, limits, paths, env vars)
│       ├── api/
│       │   ├── __init__.py
│       │   └── routes.py                  # /health, /upload, /search, /compare, /documents, /metrics
│       ├── models/
│       │   ├── __init__.py
│       │   └── schemas.py                 # Pydantic v2 request/response models
│       └── services/
│           ├── __init__.py
│           ├── chunker.py                 # PDF/TXT/MD extraction, cleaning, ~300-token chunking
│           ├── embeddings.py              # Thread-safe singleton for all 3 FastEmbed models
│           ├── qdrant_store.py            # Collection setup, batch indexing, dense/BM25/RRF query_points
│           └── retrieval.py               # Stage 1 (RRF top 30) -> Stage 2 (Cross-Encoder top 5)
│
└── frontend/
    ├── .env.example                       # Template for VITE_API_BASE_URL=http://localhost:8000
    ├── index.html
    ├── package.json                       # React 18, Vite 5, Tailwind CSS 3
    ├── postcss.config.js
    ├── tailwind.config.js
    ├── vite.config.js
    └── src/
        ├── main.jsx
        ├── index.css
        ├── App.jsx                        # Top-level state, tab navigation, live health/doc sync
        ├── api/
        │   └── client.js                  # Fetch + XMLHttpRequest (upload progress) API client
        └── components/
            ├── Header.jsx                 # App title, 4-tab nav, Qdrant/backend status badge
            ├── ResultCard.jsx             # Score badges, rank-change pill, keyword highlighting
            ├── SearchPage.jsx             # Query input, mode selector, file filter, top-k selector
            ├── ComparePage.jsx            # 4-column side-by-side comparison with per-mode latency
            ├── DocumentsPage.jsx          # Drag-and-drop upload with progress, file list, delete
            └── EvaluationPage.jsx         # Phase 7 BEIR SciFact metrics table & bar charts
```

---

## Prerequisites

- **Docker Desktop** (running)
- **Python 3.11+**
- **Node.js 18+** and **npm**

---

## Quick Start

### Option 1: Run Backend + Qdrant with Docker Compose (Recommended)

1. **Start Qdrant and FastAPI:**
   ```powershell
   docker compose up --build -d
   ```
   - Qdrant dashboard: `http://localhost:6333/dashboard`
   - FastAPI Swagger UI: `http://localhost:8000/docs`

2. **Start the React frontend:**
   ```powershell
   cd frontend
   Copy-Item .env.example .env
   npm install
   npm run dev
   ```
   Open **`http://localhost:5173`**.

---

### Option 2: Run Backend Locally in a Python Virtual Environment

1. **Start Qdrant in Docker:**
   ```powershell
   docker compose up -d qdrant
   ```

2. **Create `.venv` and install backend dependencies:**
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install --upgrade pip
   pip install -r backend\requirements.txt
   ```

3. **Verify Qdrant + all 3 FastEmbed models:**
   ```powershell
   python check_setup.py
   ```

4. **Start FastAPI locally:**
   ```powershell
   cd backend
   uvicorn app.main:app --reload --port 8000
   ```

5. **Start the frontend (in a second terminal):**
   ```powershell
   cd frontend
   Copy-Item .env.example .env
   npm install
   npm run dev
   ```

---

## CLI Scripts & Pipeline Verification

Run these from the project root with your `.venv` activated and Qdrant running:

- **Verify Qdrant connectivity & model loading:**
  ```powershell
  python check_setup.py
  ```
- **Test document ingestion & ~300-token chunk statistics:**
  ```powershell
  $env:PYTHONPATH="backend"; python -m app.services.chunker
  ```
- **Index sample docs & test Hybrid RRF + metadata filtering:**
  ```powershell
  $env:PYTHONPATH="backend"; python -m app.services.qdrant_store
  ```
- **Compare Dense Semantic vs Sparse BM25 side by side:**
  ```powershell
  python compare.py
  ```
- **Test full 2-stage Hybrid RRF (top 30) $\rightarrow$ Cross-Encoder Re-Ranking (top 5):**
  ```powershell
  $env:PYTHONPATH="backend"; python -m app.services.retrieval
  ```
- **Run BEIR SciFact Evaluation (validation tuning + held-out test split):**
  ```powershell
  python evaluate_scifact.py
  ```
  Generates:
  - `data/beir/scifact_results.json` (served by `GET /metrics` and the **Evaluation** UI tab)
  - `data/beir/scifact_evaluation.png` (2-panel Recall@10 / MRR@10 / NDCG@10 and Latency chart)

---

## FastAPI Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Returns Qdrant connectivity, collection point count, and model load status |
| `POST` | `/upload` | Accepts `.pdf`, `.txt`, or `.md`, chunks into ~300 tokens, and indexes both vectors |
| `POST` | `/search` | Runs `dense`, `bm25`, `hybrid`, or `rerank` with `limit` and optional metadata `filters` |
| `POST` | `/compare` | Runs all 4 modes side by side and returns per-mode latency |
| `GET` | `/documents` | Lists all indexed documents with page, chunk, and token counts |
| `DELETE` | `/documents/{document_id}` | Deletes all chunks for a given `document_id` from Qdrant |
| `GET` | `/metrics` | Returns the saved BEIR SciFact evaluation report (`data/beir/scifact_results.json`) |

### Example `curl.exe` Commands (Windows PowerShell)

```powershell
# Health check
curl.exe -s http://localhost:8000/health

# Upload a document
curl.exe -s -X POST http://localhost:8000/upload -F "file=@data/sample_docs/hybrid_search_guide.md"

# Search with Hybrid + Re-ranking and optional file filter
curl.exe -s -X POST http://localhost:8000/search -H "Content-Type: application/json" -d "{\"query\":\"How does RRF work?\",\"mode\":\"rerank\",\"limit\":5,\"filters\":{\"file_name\":\"hybrid_search_guide.md\"}}"

# Compare all 4 modes side by side
curl.exe -s -X POST http://localhost:8000/compare -H "Content-Type: application/json" -d "{\"query\":\"ERR_CONNECTION_REFUSED\",\"limit\":3}"

# List documents & view Phase 7 evaluation metrics
curl.exe -s http://localhost:8000/documents
curl.exe -s http://localhost:8000/metrics
```

---

## Frontend Pages

1. **Search:** Query input, retrieval mode selector (`Dense`, `BM25`, `Hybrid`, `Hybrid + Re-rank`), file filter, Top-K selector, and result cards with source file, page, score, RRF rank-change badge, and highlighted query terms.
2. **Compare:** 4-column side-by-side comparison across `Dense`, `BM25`, `Hybrid RRF`, and `Hybrid + Re-rank` with per-mode latency.
3. **Documents:** Drag-and-drop file upload with real upload progress bar, indexed document table, and per-document delete action.
4. **Evaluation:** Displays the BEIR SciFact held-out test metrics (`Recall@10`, `MRR@10`, `NDCG@10`, `Avg Latency`) as a table and comparison bar charts.
