import React, { useState } from "react";
import { compareSearch } from "../api/client";
import ResultCard from "./ResultCard";
import { Card } from "./ui/Card";
import { SkeletonCard } from "./ui/Skeleton";
import { useToast } from "./ui/ToastProvider";

const COLUMNS = [
  { key: "dense", title: "1. Dense", subtitle: "BGE-small only", badge: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300" },
  { key: "bm25", title: "2. BM25", subtitle: "Sparse + IDF only", badge: "bg-sky-50 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300" },
  { key: "hybrid", title: "3. Hybrid RRF", subtitle: "2 Prefetches + RRF", badge: "bg-violet-50 text-violet-700 dark:bg-violet-950/70 dark:text-violet-300" },
  { key: "rerank", title: "4. Hybrid + Re-rank", subtitle: "RRF + MiniLM Cross-Encoder", badge: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300" },
];

export default function ComparePage() {
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(5);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState(null);

  async function handleCompare(event) {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setError("Please enter a query to compare all 4 modes.");
      toast.error("Please enter a query to compare all 4 modes.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const result = await compareSearch({ query: trimmed, limit: Number(limit) });
      setData(result);
    } catch (err) {
      const msg = err.message || "Comparison request failed.";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="space-y-6">
      <Card className="p-5">
        <form onSubmit={handleCompare} className="flex flex-col gap-3 sm:flex-row">
          <label htmlFor="compare-query-input" className="sr-only">
            Comparison query
          </label>
          <input
            id="compare-query-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Compare all 4 modes side by side (e.g., 'ERR_CONNECTION_REFUSED' or 'paraphrases')..."
            className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-indigo-900"
          />
          <label htmlFor="compare-limit-select" className="sr-only">
            Results per mode
          </label>
          <select
            id="compare-limit-select"
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {[3, 5, 10].map((n) => (
              <option key={n} value={n}>
                Top {n}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Comparing..." : "Compare All 4"}
          </button>
        </form>
      </Card>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {COLUMNS.map((col) => (
            <SkeletonCard key={col.key} lines={4} />
          ))}
        </div>
      )}

      {!loading && !data && !error && (
        <Card className="border-dashed p-8 text-center">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Compare All 4 Retrieval Modes Side by Side
          </h3>
          <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Run one query across <strong>Dense</strong>, <strong>BM25</strong>,{" "}
            <strong>Hybrid RRF</strong>, and <strong>Hybrid + Re-rank</strong> simultaneously to see
            how rankings and query latency differ.
          </p>
        </Card>
      )}

      {!loading && data && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span>
              Comparing <strong className="text-slate-900 dark:text-slate-100">{data.query}</strong> (Top {data.limit} per mode)
            </span>
            <span className="rounded-full bg-slate-200/70 px-3 py-1 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              Total comparison time: {data.total_latency_ms} ms
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {COLUMNS.map((col) => {
              const colData = data.comparisons?.[col.key];
              const results = colData?.results || [];

              return (
                <div
                  key={col.key}
                  className="flex flex-col rounded-2xl border border-slate-200 bg-slate-100/70 p-3 dark:border-slate-800 dark:bg-slate-900/50"
                >
                  <div className="mb-3 flex items-start justify-between gap-2 rounded-xl bg-white p-3 shadow-sm dark:bg-slate-900">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {col.title}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {col.subtitle}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${col.badge}`}
                    >
                      {colData ? `${colData.latency_ms} ms` : "-"}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {results.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                        No matches found.
                      </div>
                    ) : (
                      results.map((item) => (
                        <ResultCard
                          key={`${col.key}-${item.chunk_id}-${item.rank}`}
                          item={item}
                          query={data.query}
                          compact
                        />
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
