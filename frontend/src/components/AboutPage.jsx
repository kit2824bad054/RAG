import React from "react";
import { Card } from "./ui/Card";

const ARCHITECTURE_LAYERS = [
  {
    title: "1. React + Vite + Tailwind Frontend",
    detail:
      "Single-page application communicating with FastAPI over HTTP/JSON and FormData (XMLHttpRequest for live upload progress). Supports light/dark themes, keyboard shortcuts, and interactive pipeline tracing.",
  },
  {
    title: "2. FastAPI Backend + SQLite",
    detail:
      "Loads all three FastEmbed ONNX models once at startup via lifespan, handles PDF/TXT/MD chunking, exposes /search, /search/trace, /compare, /documents, /stats, /metrics, /feedback, and /history, and logs feedback/queries in SQLite.",
  },
  {
    title: "3. Qdrant Vector Engine",
    detail:
      "Stores named 384-dim Cosine dense vectors ('dense') and IDF-scaled sparse vectors ('bm25') in one collection, executing parallel Prefetch branches and RRF fusion server-side via query_points.",
  },
  {
    title: "4. CPU-Friendly FastEmbed Models",
    detail:
      "Runs entirely on CPU via ONNX Runtime: BAAI/bge-small-en-v1.5 (dense), Qdrant/bm25 (sparse lexical), and Xenova/ms-marco-MiniLM-L-6-v2 (second-stage cross-encoder re-ranker).",
  },
];

const LIMITATIONS = [
  {
    title: "CPU Cross-Encoder Latency",
    detail:
      "Bi-encoder vector lookups inside Qdrant take milliseconds, whereas cross-encoder re-ranking runs full transformer self-attention over every (query, chunk) pair at query time. Keeping rerank_depth between 15 and 30 balances precision and speed on CPU.",
  },
  {
    title: "Domain Shift on General Pre-Trained Models",
    detail:
      "Xenova/ms-marco-MiniLM-L-6-v2 was trained on MS MARCO web search passages. On specialized scientific, legal, or medical corpora (like BEIR SciFact), general-domain re-rankers may not always outperform tuned hybrid RRF without domain fine-tuning.",
  },
  {
    title: "PDF Text Extraction Assumes Selectable Text",
    detail:
      "pypdf extracts embedded text layers cleanly, but scanned image-only PDFs without OCR will yield no extractable text and will be rejected during upload.",
  },
  {
    title: "Retrieval-Only (No LLM Answer Synthesis)",
    detail:
      "This system focuses strictly on accurate document chunk retrieval, fusion, and re-ranking—returning verifiable source passages and page numbers without hallucinated generative summaries.",
  },
  {
    title: "Local Single-Node Storage",
    detail:
      "Search history and thumbs up/down feedback live in a local SQLite file (data/rag_app.db) without multi-user authentication or per-tenant access control.",
  },
];

export default function AboutPage() {
  return (
    <div className="space-y-8">
      <Card className="p-6 sm:p-8">
        <span className="inline-flex rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
          Architecture & Design Notes
        </span>
        <h1 className="mt-3 text-2xl font-bold text-slate-900 dark:text-white">
          About Hybrid Retrieval System
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Built as a complete full-stack AI engineering project combining semantic embeddings,
          BM25 lexical matching, Reciprocal Rank Fusion (RRF), and cross-encoder re-ranking in a
          transparent, inspectable architecture.
        </p>

        <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 font-mono text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200 overflow-x-auto">
          Documents (.pdf/.txt/.md) → ~300-token chunks (50 overlap) → Dense (BGE-small) + BM25 (IDF)
          → Qdrant query_points (2 × 50 prefetches) → RRF Fusion (top 30) → Cross-Encoder → Top 5
        </div>
      </Card>

      <section className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          System Architecture
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {ARCHITECTURE_LAYERS.map((layer) => (
            <Card key={layer.title} className="p-5">
              <h3 className="text-sm font-bold text-indigo-600 dark:text-indigo-400">
                {layer.title}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {layer.detail}
              </p>
            </Card>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Known Limitations & Trade-Offs
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Important engineering constraints to keep in mind when evaluating or deploying this system.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {LIMITATIONS.map((lim) => (
            <Card key={lim.title} className="p-5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {lim.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {lim.detail}
              </p>
            </Card>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          Keyboard Shortcuts
        </h2>
        <Card className="p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
            <div className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-2.5 dark:border-slate-800">
              <span className="text-slate-700 dark:text-slate-300">
                Jump to Search & focus search box
              </span>
              <kbd className="rounded border border-slate-300 bg-slate-100 px-2 py-0.5 font-mono font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                /
              </kbd>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-2.5 dark:border-slate-800">
              <span className="text-slate-700 dark:text-slate-300">
                Close active modal, drawer, or dropdown
              </span>
              <kbd className="rounded border border-slate-300 bg-slate-100 px-2 py-0.5 font-mono font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                Esc
              </kbd>
            </div>
          </div>
        </Card>
      </section>
    </div>
  );
}
