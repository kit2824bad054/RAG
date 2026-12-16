import React, { useEffect, useState } from "react";
import { getMetrics } from "../api/client";
import { Card, CardHeader } from "./ui/Card";
import { SkeletonCard } from "./ui/Skeleton";

const METHOD_LABELS = {
  dense: "Dense (BGE-small)",
  bm25: "Sparse (BM25 + IDF)",
  hybrid_rrf: "Hybrid (Dense + BM25 + RRF)",
  hybrid_rerank: "Hybrid + Cross-Encoder",
};

const SHORT_LABELS = {
  dense: "Dense",
  bm25: "BM25",
  hybrid_rrf: "Hybrid RRF",
  hybrid_rerank: "Hybrid + Rerank",
};

export default function EvaluationPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [metricsData, setMetricsData] = useState(null);

  async function fetchMetrics() {
    setLoading(true);
    setError("");
    try {
      const data = await getMetrics();
      setMetricsData(data);
    } catch (err) {
      setError(err.message || "Failed to load evaluation metrics.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchMetrics();
  }, []);

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonCard lines={2} />
        <SkeletonCard lines={4} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
        {error}
      </div>
    );
  }

  if (!metricsData?.available || !metricsData?.report) {
    return (
      <Card className="border-dashed p-8 text-center">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          No Evaluation Report Found Yet
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          {metricsData?.message ||
            "Run Phase 7 evaluation first to generate BEIR SciFact metrics."}
        </p>
        <code className="mt-4 inline-block rounded-lg bg-slate-900 px-4 py-2 text-xs text-slate-100 dark:bg-slate-950">
          .\.venv\Scripts\python.exe evaluate_scifact.py
        </code>
      </Card>
    );
  }

  const report = metricsData.report;
  const results = report.test_results || [];
  const maxLatency = Math.max(...results.map((r) => r.avg_latency_ms || 0), 1);

  return (
    <section className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Dataset</div>
          <div className="mt-1 text-base font-bold text-slate-900 dark:text-white">
            {report.dataset}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {report.corpus_size} abstracts
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Held-Out Test Split</div>
          <div className="mt-1 text-base font-bold text-slate-900 dark:text-white">
            {report.test_queries} queries
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {report.test_split}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Tuned Prefetch Limit</div>
          <div className="mt-1 text-base font-bold text-indigo-600 dark:text-indigo-400">
            {report.tuned_params?.prefetch_limit ?? "-"}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            from {report.validation_queries_used} val queries
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Tuned Re-rank Depth</div>
          <div className="mt-1 text-base font-bold text-indigo-600 dark:text-indigo-400">
            {report.tuned_params?.rerank_depth ?? "-"}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            candidates to cross-encoder
          </div>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <CardHeader
          title="Test Split Comparison Table (Recall@10, MRR@10, NDCG@10 & Latency)"
          subtitle={`Evaluated once on held-out ${report.test_split} in Qdrant collection '${report.collection}'`}
          action={
            <button
              type="button"
              onClick={fetchMetrics}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Reload
            </button>
          }
        />

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-800">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3 text-left font-semibold">Method</th>
                <th className="px-5 py-3 text-right font-semibold">Recall@10</th>
                <th className="px-5 py-3 text-right font-semibold">MRR@10</th>
                <th className="px-5 py-3 text-right font-semibold">NDCG@10</th>
                <th className="px-5 py-3 text-right font-semibold">Avg Latency (ms)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-900">
              {results.map((row) => (
                <tr key={row.method} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-5 py-3 font-medium text-slate-900 dark:text-slate-100">
                    {METHOD_LABELS[row.method] || row.method}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-slate-800 dark:text-slate-200">
                    {Number(row.recall_at_10).toFixed(4)}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-slate-800 dark:text-slate-200">
                    {Number(row.mrr_at_10).toFixed(4)}
                  </td>
                  <td className="px-5 py-3 text-right font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                    {Number(row.ndcg_at_10).toFixed(4)}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-slate-700 dark:text-slate-300">
                    {Number(row.avg_latency_ms).toFixed(2)} ms
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Retrieval Quality Comparison
            </h3>
            <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-sm bg-blue-600" /> Recall@10
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> MRR@10
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" /> NDCG@10
              </span>
            </div>
          </div>

          <div className="space-y-4">
            {results.map((row) => (
              <div key={row.method} className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {SHORT_LABELS[row.method] || row.method}
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <div className="h-3 flex-1 overflow-hidden rounded bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded bg-blue-600"
                        style={{ width: `${Math.min(100, row.recall_at_10 * 100)}%` }}
                      />
                    </div>
                    <span className="w-12 text-right font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      {row.recall_at_10.toFixed(3)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-3 flex-1 overflow-hidden rounded bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded bg-emerald-500"
                        style={{ width: `${Math.min(100, row.mrr_at_10 * 100)}%` }}
                      />
                    </div>
                    <span className="w-12 text-right font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      {row.mrr_at_10.toFixed(3)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-3 flex-1 overflow-hidden rounded bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded bg-amber-500"
                        style={{ width: `${Math.min(100, row.ndcg_at_10 * 100)}%` }}
                      />
                    </div>
                    <span className="w-12 text-right font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      {row.ndcg_at_10.toFixed(3)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="mb-4 text-sm font-semibold text-slate-900 dark:text-slate-100">
            Average Query Latency (ms / query)
          </h3>

          <div className="space-y-4">
            {results.map((row) => {
              const pct = (row.avg_latency_ms / maxLatency) * 100;
              return (
                <div key={row.method} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {SHORT_LABELS[row.method] || row.method}
                    </span>
                    <span className="font-mono text-slate-700 dark:text-slate-300">
                      {row.avg_latency_ms.toFixed(2)} ms
                    </span>
                  </div>
                  <div className="h-5 w-full overflow-hidden rounded-md bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-md ${
                        row.method === "hybrid_rerank"
                          ? "bg-rose-500"
                          : row.method === "hybrid_rrf"
                          ? "bg-violet-500"
                          : row.method === "bm25"
                          ? "bg-sky-500"
                          : "bg-slate-600"
                      }`}
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </section>
  );
}
