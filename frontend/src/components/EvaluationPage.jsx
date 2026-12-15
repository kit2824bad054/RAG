import React, { useEffect, useState } from "react";
import { getMetrics } from "../api/client";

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
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Loading Phase 7 BEIR SciFact evaluation results...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
        {error}
      </div>
    );
  }

  if (!metricsData?.available || !metricsData?.report) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
        <h2 className="text-base font-semibold text-slate-900">
          No Evaluation Report Found Yet
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          {metricsData?.message ||
            "Run Phase 7 evaluation first to generate BEIR SciFact metrics."}
        </p>
        <code className="mt-4 inline-block rounded-lg bg-slate-900 px-4 py-2 text-xs text-slate-100">
          python evaluate_scifact.py
        </code>
      </div>
    );
  }

  const report = metricsData.report;
  const results = report.test_results || [];
  const maxLatency = Math.max(...results.map((r) => r.avg_latency_ms || 0), 1);

  return (
    <section className="space-y-6">
      {/* Summary Header Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">Dataset</div>
          <div className="mt-1 text-base font-bold text-slate-900">
            {report.dataset}
          </div>
          <div className="text-xs text-slate-500">{report.corpus_size} abstracts</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">Held-Out Test Split</div>
          <div className="mt-1 text-base font-bold text-slate-900">
            {report.test_queries} queries
          </div>
          <div className="text-xs text-slate-500">{report.test_split}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">Tuned Prefetch Limit</div>
          <div className="mt-1 text-base font-bold text-indigo-700">
            {report.tuned_params?.prefetch_limit ?? "-"}
          </div>
          <div className="text-xs text-slate-500">
            from {report.validation_queries_used} val queries
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">Tuned Re-rank Depth</div>
          <div className="mt-1 text-base font-bold text-indigo-700">
            {report.tuned_params?.rerank_depth ?? "-"}
          </div>
          <div className="text-xs text-slate-500">candidates to cross-encoder</div>
        </div>
      </div>

      {/* Metrics Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Test Split Comparison Table (Recall@10, MRR@10, NDCG@10 & Latency)
            </h2>
            <p className="text-xs text-slate-500">
              Evaluated once on held-out {report.test_split} in Qdrant collection '{report.collection}'
            </p>
          </div>
          <button
            type="button"
            onClick={fetchMetrics}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Reload
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 text-left font-semibold">Method</th>
                <th className="px-5 py-3 text-right font-semibold">Recall@10</th>
                <th className="px-5 py-3 text-right font-semibold">MRR@10</th>
                <th className="px-5 py-3 text-right font-semibold">NDCG@10</th>
                <th className="px-5 py-3 text-right font-semibold">Avg Latency (ms)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {results.map((row) => (
                <tr key={row.method} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3 font-medium text-slate-900">
                    {METHOD_LABELS[row.method] || row.method}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-slate-800">
                    {Number(row.recall_at_10).toFixed(4)}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-slate-800">
                    {Number(row.mrr_at_10).toFixed(4)}
                  </td>
                  <td className="px-5 py-3 text-right font-mono font-semibold text-indigo-700">
                    {Number(row.ndcg_at_10).toFixed(4)}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-slate-700">
                    {Number(row.avg_latency_ms).toFixed(2)} ms
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bar Charts (Retrieval Quality & Latency) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Retrieval Quality Grouped Bar Chart */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Retrieval Quality Comparison
            </h3>
            <div className="flex items-center gap-3 text-xs text-slate-600">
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
                <div className="text-xs font-semibold text-slate-700">
                  {SHORT_LABELS[row.method] || row.method}
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <div className="h-3 flex-1 rounded bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded bg-blue-600"
                        style={{ width: `${Math.min(100, row.recall_at_10 * 100)}%` }}
                      />
                    </div>
                    <span className="w-12 text-right font-mono text-[11px] text-slate-600">
                      {row.recall_at_10.toFixed(3)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-3 flex-1 rounded bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded bg-emerald-500"
                        style={{ width: `${Math.min(100, row.mrr_at_10 * 100)}%` }}
                      />
                    </div>
                    <span className="w-12 text-right font-mono text-[11px] text-slate-600">
                      {row.mrr_at_10.toFixed(3)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-3 flex-1 rounded bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded bg-amber-500"
                        style={{ width: `${Math.min(100, row.ndcg_at_10 * 100)}%` }}
                      />
                    </div>
                    <span className="w-12 text-right font-mono text-[11px] text-slate-600">
                      {row.ndcg_at_10.toFixed(3)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Average Latency Bar Chart */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">
            Average Query Latency (ms / query)
          </h3>

          <div className="space-y-4">
            {results.map((row) => {
              const pct = (row.avg_latency_ms / maxLatency) * 100;
              return (
                <div key={row.method} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-slate-700">
                      {SHORT_LABELS[row.method] || row.method}
                    </span>
                    <span className="font-mono text-slate-700">
                      {row.avg_latency_ms.toFixed(2)} ms
                    </span>
                  </div>
                  <div className="h-5 w-full rounded-md bg-slate-100 overflow-hidden">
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
        </div>
      </div>
    </section>
  );
}
