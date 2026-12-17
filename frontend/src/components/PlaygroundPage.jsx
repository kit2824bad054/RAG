import React, { useState } from "react";
import { searchTrace, updateSearchSettings } from "../api/client";
import ResultCard from "./ResultCard";
import { Card, CardHeader } from "./ui/Card";
import { SkeletonCard, SkeletonTable } from "./ui/Skeleton";
import { useToast } from "./ui/ToastProvider";

const DEFAULT_SETTINGS = {
  prefetch_limit: 50,
  rerank_depth: 30,
  rrf_k: 60,
  dense_weight: 1.0,
  bm25_weight: 1.0,
};

const SAMPLE_QUERIES = [
  "How does RRF combine keyword and meaning search?",
  "ERR_CONNECTION_REFUSED",
  "sentences expressing identical concepts using different vocabulary",
];

function buildRankMovementRows(defaultResults, customResults) {
  const map = new Map();

  defaultResults.forEach((item, idx) => {
    map.set(item.chunk_id, {
      chunk_id: item.chunk_id,
      file_name: item.file_name,
      page: item.page,
      chunk_number: item.chunk_number,
      text: item.text,
      defaultRank: item.new_rank ?? idx + 1,
      defaultScore: item.rerank_score ?? item.score,
      defaultRrf: item.rrf_score,
      customRank: null,
      customScore: null,
      customRrf: null,
    });
  });

  customResults.forEach((item, idx) => {
    const existing = map.get(item.chunk_id);
    if (existing) {
      existing.customRank = item.new_rank ?? idx + 1;
      existing.customScore = item.rerank_score ?? item.score;
      existing.customRrf = item.rrf_score;
    } else {
      map.set(item.chunk_id, {
        chunk_id: item.chunk_id,
        file_name: item.file_name,
        page: item.page,
        chunk_number: item.chunk_number,
        text: item.text,
        defaultRank: null,
        defaultScore: null,
        defaultRrf: null,
        customRank: item.new_rank ?? idx + 1,
        customScore: item.rerank_score ?? item.score,
        customRrf: item.rrf_score,
      });
    }
  });

  return Array.from(map.values()).sort((a, b) => {
    const ar = a.customRank ?? 999;
    const br = b.customRank ?? 999;
    if (ar !== br) return ar - br;
    return (a.defaultRank ?? 999) - (b.defaultRank ?? 999);
  });
}

export default function PlaygroundPage() {
  const toast = useToast();
  const [query, setQuery] = useState("How does RRF combine keyword and meaning search?");
  const [limit, setLimit] = useState(5);
  const [customSettings, setCustomSettings] = useState({ ...DEFAULT_SETTINGS });

  const [loading, setLoading] = useState(false);
  const [savingDefaults, setSavingDefaults] = useState(false);
  const [error, setError] = useState("");
  const [comparison, setComparison] = useState(null);

  function updateSlider(key, rawValue) {
    const num = Number(rawValue);
    setCustomSettings((prev) => {
      const next = { ...prev, [key]: num };
      // Keep prefetch_limit >= rerank_depth for clean Qdrant prefetch behavior
      if (key === "rerank_depth" && num > next.prefetch_limit) {
        next.prefetch_limit = num;
      }
      if (key === "prefetch_limit" && num < next.rerank_depth) {
        next.rerank_depth = num;
      }
      return next;
    });
  }

  function handleReset() {
    setCustomSettings({ ...DEFAULT_SETTINGS });
    toast.info("Sliders reset to default settings.");
  }

  async function handleSaveDefaults() {
    setSavingDefaults(true);
    try {
      await updateSearchSettings(customSettings);
      toast.success("Saved custom sliders as active backend defaults.");
    } catch (err) {
      toast.error(err.message || "Failed to save backend defaults.");
    } finally {
      setSavingDefaults(false);
    }
  }

  async function handleRun(event) {
    if (event) event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setError("Please enter a query to test.");
      toast.error("Please enter a query to test.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const [defaultTrace, customTrace] = await Promise.all([
        searchTrace({
          query: trimmed,
          limit: Number(limit),
          settings: { ...DEFAULT_SETTINGS },
        }),
        searchTrace({
          query: trimmed,
          limit: Number(limit),
          settings: { ...customSettings },
        }),
      ]);

      setComparison({
        query: trimmed,
        limit: Number(limit),
        defaultParams: { ...DEFAULT_SETTINGS },
        customParams: { ...customSettings },
        defaultTrace,
        customTrace,
      });
    } catch (err) {
      const msg = err.message || "Playground comparison failed.";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  const defaultResults = comparison?.defaultTrace?.reranked_results || [];
  const customResults = comparison?.customTrace?.reranked_results || [];
  const movementRows = comparison
    ? buildRankMovementRows(defaultResults, customResults)
    : [];

  const defLat = comparison?.defaultTrace?.stage_latencies_ms || {};
  const cusLat = comparison?.customTrace?.stage_latencies_ms || {};
  const maxTotalMs = Math.max(defLat.total_ms || 0, cusLat.total_ms || 0, 1);

  const latencyStages = [
    { key: "dense_ms", label: "Dense Prefetch" },
    { key: "bm25_ms", label: "BM25 Prefetch" },
    { key: "rrf_ms", label: "RRF Fusion" },
    { key: "rerank_ms", label: "Cross-Encoder" },
    { key: "total_ms", label: "Total Latency" },
  ];

  return (
    <section className="space-y-6">
      {/* Controls & Sliders */}
      <Card className="p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Retrieval Tuning Playground
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Adjust prefetch limit, re-rank depth, RRF k, and fusion weights to compare against default settings.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleReset}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Reset to default
            </button>
            <button
              type="button"
              onClick={handleSaveDefaults}
              disabled={savingDefaults}
              className="rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-60 dark:border-indigo-900/60 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
            >
              {savingDefaults ? "Saving..." : "Set as Backend Defaults"}
            </button>
          </div>
        </div>

        <form onSubmit={handleRun} className="space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter a test query..."
              className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-indigo-900"
            />
            <select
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
              {loading ? "Running..." : "Run Comparison"}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Samples:
            </span>
            {SAMPLE_QUERIES.map((sq) => (
              <button
                key={sq}
                type="button"
                onClick={() => setQuery(sq)}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-700 hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                {sq.length > 42 ? `${sq.slice(0, 42)}...` : sq}
              </button>
            ))}
          </div>

          {/* 5 Parameter Sliders */}
          <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2 lg:grid-cols-5 dark:border-slate-800">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-slate-700 dark:text-slate-200">
                  Prefetch Limit
                </label>
                <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                  {customSettings.prefetch_limit}
                </span>
              </div>
              <input
                type="range"
                min="10"
                max="150"
                step="5"
                value={customSettings.prefetch_limit}
                onChange={(e) => updateSlider("prefetch_limit", e.target.value)}
                className="mt-2 w-full accent-indigo-600"
              />
              <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                <span>10</span>
                <span>Default: 50</span>
                <span>150</span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-slate-700 dark:text-slate-200">
                  Re-rank Depth
                </label>
                <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                  {customSettings.rerank_depth}
                </span>
              </div>
              <input
                type="range"
                min="5"
                max="100"
                step="5"
                value={customSettings.rerank_depth}
                onChange={(e) => updateSlider("rerank_depth", e.target.value)}
                className="mt-2 w-full accent-indigo-600"
              />
              <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                <span>5</span>
                <span>Default: 30</span>
                <span>100</span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-slate-700 dark:text-slate-200">
                  RRF k
                </label>
                <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                  {customSettings.rrf_k}
                </span>
              </div>
              <input
                type="range"
                min="1"
                max="150"
                step="1"
                value={customSettings.rrf_k}
                onChange={(e) => updateSlider("rrf_k", e.target.value)}
                className="mt-2 w-full accent-indigo-600"
              />
              <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                <span>1</span>
                <span>Default: 60</span>
                <span>150</span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-slate-700 dark:text-slate-200">
                  Dense Weight
                </label>
                <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                  {customSettings.dense_weight.toFixed(1)}
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="3"
                step="0.1"
                value={customSettings.dense_weight}
                onChange={(e) => updateSlider("dense_weight", e.target.value)}
                className="mt-2 w-full accent-blue-600"
              />
              <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                <span>0.0</span>
                <span>Default: 1.0</span>
                <span>3.0</span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-slate-700 dark:text-slate-200">
                  BM25 Weight
                </label>
                <span className="font-mono font-bold text-sky-600 dark:text-sky-400">
                  {customSettings.bm25_weight.toFixed(1)}
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="3"
                step="0.1"
                value={customSettings.bm25_weight}
                onChange={(e) => updateSlider("bm25_weight", e.target.value)}
                className="mt-2 w-full accent-sky-600"
              />
              <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                <span>0.0</span>
                <span>Default: 1.0</span>
                <span>3.0</span>
              </div>
            </div>
          </div>
        </form>
      </Card>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading && (
        <div className="space-y-4">
          <Card className="overflow-hidden">
            <SkeletonTable rows={4} />
          </Card>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <SkeletonCard lines={4} />
            <SkeletonCard lines={4} />
          </div>
        </div>
      )}

      {!loading && !comparison && !error && (
        <Card className="border-dashed p-8 text-center">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Tune Retrieval Hyperparameters Live
          </h3>
          <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Adjust <strong>Prefetch Limit</strong>, <strong>Re-rank Depth</strong>,{" "}
            <strong>RRF k</strong>, or <strong>Dense / BM25 weights</strong> with the sliders above,
            then click <strong>Run Comparison</strong> to see exact rank movement and latency changes.
          </p>
        </Card>
      )}

      {!loading && comparison && (
        <div className="space-y-6">
          {/* Rank Movement Table + Latency Comparison */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            {/* Rank Movement Table */}
            <Card className="overflow-hidden xl:col-span-2">
              <CardHeader
                title="Rank Movement Per Result (Default vs Custom)"
                subtitle={`Comparing custom settings against baseline (prefetch=50, depth=30, k=60, 1.0/1.0)`}
              />

              {movementRows.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                  No results returned for this query.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-xs sm:text-sm dark:divide-slate-800">
                    <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3 text-left font-semibold">Result Chunk</th>
                        <th className="px-4 py-3 text-center font-semibold">Default Rank</th>
                        <th className="px-4 py-3 text-center font-semibold">Custom Rank</th>
                        <th className="px-4 py-3 text-center font-semibold">Movement</th>
                        <th className="px-4 py-3 text-right font-semibold">Custom Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-900">
                      {movementRows.map((row) => {
                        let movementLabel = "• 0";
                        let movementStyle =
                          "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300";

                        if (row.defaultRank === null && row.customRank !== null) {
                          movementLabel = "★ Entered";
                          movementStyle =
                            "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300";
                        } else if (row.customRank === null && row.defaultRank !== null) {
                          movementLabel = "✕ Dropped";
                          movementStyle =
                            "bg-amber-50 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300";
                        } else if (row.defaultRank !== null && row.customRank !== null) {
                          const diff = row.defaultRank - row.customRank;
                          if (diff > 0) {
                            movementLabel = `↑ +${diff}`;
                            movementStyle =
                              "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300";
                          } else if (diff < 0) {
                            movementLabel = `↓ ${diff}`;
                            movementStyle =
                              "bg-rose-50 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300";
                          }
                        }

                        return (
                          <tr key={row.chunk_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <td className="px-4 py-3">
                              <div className="font-semibold text-slate-900 dark:text-slate-100">
                                {row.file_name}{" "}
                                <span className="font-normal text-xs text-slate-500 dark:text-slate-400">
                                  (p.{row.page} c.{row.chunk_number})
                                </span>
                              </div>
                              <div className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                                {row.text}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-center font-mono text-slate-700 dark:text-slate-300">
                              {row.defaultRank ? `#${row.defaultRank}` : "—"}
                            </td>
                            <td className="px-4 py-3 text-center font-mono font-semibold text-slate-900 dark:text-white">
                              {row.customRank ? `#${row.customRank}` : "—"}
                            </td>
                            <td className="px-4 py-3 text-center">
                              <span
                                className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${movementStyle}`}
                              >
                                {movementLabel}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs text-indigo-600 dark:text-indigo-400">
                              {row.customScore !== null ? row.customScore.toFixed(4) : "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            {/* Latency Comparison */}
            <Card className="p-5 flex flex-col justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Latency Comparison (ms)
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Baseline vs custom slider parameters per stage
                </p>

                <div className="mt-4 space-y-3.5">
                  {latencyStages.map((stage) => {
                    const dVal = defLat[stage.key] || 0;
                    const cVal = cusLat[stage.key] || 0;
                    const diff = cVal - dVal;

                    return (
                      <div key={stage.key} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">
                            {stage.label}
                          </span>
                          <span
                            className={`font-mono text-[11px] font-medium ${
                              diff > 5
                                ? "text-rose-600 dark:text-rose-400"
                                : diff < -5
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-slate-500 dark:text-slate-400"
                            }`}
                          >
                            {diff >= 0 ? `+${diff.toFixed(1)}` : diff.toFixed(1)} ms
                          </span>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="w-12 text-[10px] text-slate-500 dark:text-slate-400">
                              Default
                            </span>
                            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                              <div
                                className="h-full rounded-full bg-slate-400 dark:bg-slate-500"
                                style={{ width: `${Math.max(4, (dVal / maxTotalMs) * 100)}%` }}
                              />
                            </div>
                            <span className="w-14 text-right font-mono text-[11px] text-slate-600 dark:text-slate-400">
                              {dVal.toFixed(1)}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="w-12 text-[10px] text-indigo-600 dark:text-indigo-400">
                              Custom
                            </span>
                            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                              <div
                                className="h-full rounded-full bg-indigo-600 dark:bg-indigo-500"
                                style={{ width: `${Math.max(4, (cVal / maxTotalMs) * 100)}%` }}
                              />
                            </div>
                            <span className="w-14 text-right font-mono text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                              {cVal.toFixed(1)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Card>
          </div>

          {/* Side-by-Side Result Cards */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Default Settings Results
                </h3>
                <span className="rounded-full bg-slate-200/70 px-2.5 py-0.5 font-mono text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {defLat.total_ms ?? 0} ms
                </span>
              </div>
              {defaultResults.map((item) => (
                <ResultCard
                  key={`def-${item.chunk_id}-${item.new_rank}`}
                  item={item}
                  query={comparison.query}
                  appliedSettings={comparison.defaultParams}
                  compact
                />
              ))}
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-indigo-700 dark:text-indigo-300">
                  Custom Settings Results
                </h3>
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                  {cusLat.total_ms ?? 0} ms
                </span>
              </div>
              {customResults.map((item) => (
                <ResultCard
                  key={`cus-${item.chunk_id}-${item.new_rank}`}
                  item={item}
                  query={comparison.query}
                  appliedSettings={comparison.customParams}
                  compact
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
