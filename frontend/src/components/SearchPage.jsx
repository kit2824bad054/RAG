import React, { useState } from "react";
import { searchDocuments } from "../api/client";
import ResultCard from "./ResultCard";

const MODES = [
  { id: "dense", label: "Dense", desc: "BGE-small semantic vectors" },
  { id: "bm25", label: "BM25", desc: "Sparse keyword + IDF" },
  { id: "hybrid", label: "Hybrid", desc: "Dense + BM25 via RRF" },
  { id: "rerank", label: "Hybrid + Re-rank", desc: "RRF + MiniLM Cross-Encoder" },
];

export default function SearchPage({ documents = [] }) {
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState("rerank");
  const [limit, setLimit] = useState(5);
  const [fileFilter, setFileFilter] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [response, setResponse] = useState(null);

  async function handleSearch(event) {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setError("Please enter a search query.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const filters = fileFilter ? { file_name: fileFilter } : null;
      const data = await searchDocuments({
        query: trimmed,
        mode,
        limit: Number(limit),
        filters,
      });
      setResponse(data);
    } catch (err) {
      setError(err.message || "Search request failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <form onSubmit={handleSearch} className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ask a question or enter an exact error code (e.g., ERR_CONNECTION_REFUSED)..."
              className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Searching..." : "Search"}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 pt-1 md:grid-cols-3">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
                Retrieval Mode
              </label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {MODES.map((m) => {
                  const active = mode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMode(m.id)}
                      className={`rounded-xl border px-3 py-2 text-left transition ${
                        active
                          ? "border-indigo-600 bg-indigo-50 text-indigo-900 ring-1 ring-indigo-600"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <div className="text-xs font-semibold">{m.label}</div>
                      <div className="text-[11px] text-slate-500 truncate">{m.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
                  File Filter
                </label>
                <select
                  value={fileFilter}
                  onChange={(e) => setFileFilter(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">All files</option>
                  {documents.map((doc) => (
                    <option key={doc.document_id} value={doc.file_name}>
                      {doc.file_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
                  Top K
                </label>
                <select
                  value={limit}
                  onChange={(e) => setLimit(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                >
                  {[3, 5, 10, 15].map((n) => (
                    <option key={n} value={n}>
                      Top {n}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </form>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white p-4"
            >
              <div className="h-4 w-1/3 rounded bg-slate-200" />
              <div className="mt-3 h-3 w-full rounded bg-slate-100" />
              <div className="mt-2 h-3 w-5/6 rounded bg-slate-100" />
            </div>
          ))}
        </div>
      )}

      {!loading && response && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              Showing <strong>{response.results.length}</strong> results for{" "}
              <span className="font-semibold text-slate-900">"{response.query}"</span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-slate-200/70 px-2.5 py-1 font-medium text-slate-700">
                Latency: {response.latency_ms} ms
              </span>
              {response.timings_ms && (
                <span className="rounded-full bg-indigo-50 px-2.5 py-1 font-medium text-indigo-700">
                  RRF: {response.timings_ms.hybrid_rrf_ms} ms · Rerank:{" "}
                  {response.timings_ms.rerank_ms} ms
                </span>
              )}
            </div>
          </div>

          {response.results.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              No matching chunks found. Try uploading documents in the{" "}
              <strong>Documents</strong> tab or switching retrieval mode.
            </div>
          ) : (
            <div className="space-y-3">
              {response.results.map((item) => (
                <ResultCard
                  key={`${item.chunk_id}-${item.rank}`}
                  item={item}
                  query={response.query}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
