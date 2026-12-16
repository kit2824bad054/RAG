import React from "react";
import { Card } from "./ui/Card";

const PIPELINE_STEPS = [
  {
    step: "01",
    title: "Documents",
    desc: "Upload PDF, TXT, or MD files cleanly without creating duplicates.",
    badge: "Ingestion",
  },
  {
    step: "02",
    title: "Chunking",
    desc: "Split text into ~300-token chunks with 50 overlap and page metadata.",
    badge: "~300 tokens",
  },
  {
    step: "03",
    title: "Dense + BM25",
    desc: "Encode meaning (BGE-small 384d) and exact lexical weights (BM25 + IDF).",
    badge: "Dual Vectors",
  },
  {
    step: "04",
    title: "RRF Fusion",
    desc: "Qdrant query_points pulls 50 candidates from each branch and fuses ranks.",
    badge: "Top 30",
  },
  {
    step: "05",
    title: "Re-ranking",
    desc: "MiniLM cross-encoder reads each (query, chunk) pair with self-attention.",
    badge: "Cross-Encoder",
  },
  {
    step: "06",
    title: "Results",
    desc: "Returns the top 5 chunks with scores, rank shifts, and highlighted terms.",
    badge: "Top 5",
  },
];

const TECH_STACK = [
  {
    layer: "Frontend",
    name: "React + Vite + Tailwind CSS",
    detail: "Responsive dashboard with light/dark mode, upload progress, and trace views.",
  },
  {
    layer: "Backend API",
    name: "FastAPI + Pydantic + SQLite",
    detail: "Async REST API with startup model caching, feedback, and search history.",
  },
  {
    layer: "Vector Database",
    name: "Qdrant (query_points)",
    detail: "Single collection storing named Cosine dense and IDF-scaled BM25 vectors.",
  },
  {
    layer: "CPU Models",
    name: "FastEmbed (ONNX Runtime)",
    detail: "BAAI/bge-small-en-v1.5, Qdrant/bm25, and Xenova/ms-marco-MiniLM-L-6-v2.",
  },
];

export default function HomePage({ stats, onTryExample, onNavigate }) {
  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <Card className="relative overflow-hidden p-6 sm:p-8">
        <div className="max-w-3xl space-y-4">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
            CPU-Friendly Hybrid RAG Pipeline
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
            Hybrid Retrieval System
          </h1>
          <p className="text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
            Combine semantic meaning search with exact BM25 keyword matching inside Qdrant via
            Reciprocal Rank Fusion (RRF), then refine top candidates with a cross-encoder re-ranker.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() =>
                onTryExample("How does RRF combine keyword and meaning search?", "rerank")
              }
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              Try an example
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
              </svg>
            </button>

            <button
              type="button"
              onClick={() => onNavigate("documents")}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Manage Documents
            </button>
          </div>
        </div>

        {/* Live System Quick Stats */}
        <div className="mt-6 grid grid-cols-2 gap-3 border-t border-slate-200 pt-5 sm:grid-cols-4 dark:border-slate-800">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Indexed Documents</div>
            <div className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white">
              {stats?.documents_count ?? "-"}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Stored Chunks</div>
            <div className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white">
              {stats?.chunks_count ?? "-"}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Dense Vector Size</div>
            <div className="mt-0.5 text-lg font-bold text-indigo-600 dark:text-indigo-400">
              {stats?.vectors?.dense?.size ?? 384}d Cosine
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Collection Status</div>
            <div className="mt-0.5 text-lg font-bold capitalize text-emerald-600 dark:text-emerald-400">
              {stats?.collection_status?.replace("CollectionStatus.", "") ?? "Ready"}
            </div>
          </div>
        </div>
      </Card>

      {/* Step-by-Step How It Works Pipeline Diagram */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            How It Works
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            End-to-end two-stage retrieval pipeline executed for every query.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-6">
          {PIPELINE_STEPS.map((item, idx) => (
            <div key={item.step} className="relative flex flex-col">
              <Card className="flex h-full flex-col justify-between p-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                      STEP {item.step}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {item.badge}
                    </span>
                  </div>
                  <h3 className="mt-2.5 text-sm font-bold text-slate-900 dark:text-white">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {item.desc}
                  </p>
                </div>
              </Card>
              {idx < PIPELINE_STEPS.length - 1 && (
                <div className="hidden xl:flex absolute -right-3 top-1/2 z-10 -translate-y-1/2 h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-xs font-bold text-indigo-600 shadow-sm dark:border-slate-700 dark:bg-slate-800 dark:text-indigo-400">
                  →
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Why Hybrid? Section */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Why Hybrid Search?
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Dense embeddings and BM25 each solve a blind spot the other cannot handle alone.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <Card className="p-5 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                  Dense Wins — Meaning & Paraphrases
                </span>
              </div>
              <div className="rounded-xl bg-slate-100 px-3.5 py-2.5 font-mono text-xs text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                "sentences expressing identical concepts using different vocabulary"
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Even when a query shares <strong>zero exact keywords</strong> with a document,
                <code className="mx-1 rounded bg-slate-100 px-1 py-0.5 dark:bg-slate-800">BAAI/bge-small-en-v1.5</code>
                maps synonymous ideas close together in 384-dimensional vector space—where pure BM25 returns nothing.
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() =>
                  onTryExample(
                    "sentences expressing identical concepts using different vocabulary",
                    "dense"
                  )
                }
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
              >
                Run this query in Search →
              </button>
            </div>
          </Card>

          <Card className="p-5 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700 dark:bg-sky-950/70 dark:text-sky-300">
                  BM25 Wins — Exact Codes & Model Names
                </span>
              </div>
              <div className="rounded-xl bg-slate-100 px-3.5 py-2.5 font-mono text-xs text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                "ERR_CONNECTION_REFUSED"
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Rare error strings, product SKUs, and model IDs get broken up awkwardly by dense tokenizers.
                <code className="mx-1 rounded bg-slate-100 px-1 py-0.5 dark:bg-slate-800">Qdrant/bm25</code>
                with <code className="mx-1 rounded bg-slate-100 px-1 py-0.5 dark:bg-slate-800">Modifier.IDF</code>
                pinpoints the exact chunk containing that literal identifier.
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => onTryExample("ERR_CONNECTION_REFUSED", "bm25")}
                className="text-xs font-semibold text-sky-600 hover:text-sky-700 dark:text-sky-400 dark:hover:text-sky-300"
              >
                Run this query in Search →
              </button>
            </div>
          </Card>
        </div>
      </section>

      {/* Tech Stack */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          Tech Stack
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {TECH_STACK.map((tech) => (
            <Card key={tech.layer} className="p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                {tech.layer}
              </div>
              <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                {tech.name}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {tech.detail}
              </p>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
