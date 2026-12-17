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

function buildQualityInsight(results) {
  if (!results || results.length === 0) return "";

  const byNdcg = [...results].sort((a, b) => b.ndcg_at_10 - a.ndcg_at_10);
  const byRecall = [...results].sort((a, b) => b.recall_at_10 - a.recall_at_10);
  const byMrr = [...results].sort((a, b) => b.mrr_at_10 - a.mrr_at_10);

  const ndcgWinner = byNdcg[0];
  const recallWinner = byRecall[0];
  const mrrWinner = byMrr[0];

  const denseRow = results.find((r) => r.method === "dense");
  const bm25Row = results.find((r) => r.method === "bm25");
  const rrfRow = results.find((r) => r.method === "hybrid_rrf");
  const rerankRow = results.find((r) => r.method === "hybrid_rerank");

  const parts = [
    `${SHORT_LABELS[ndcgWinner.method] || ndcgWinner.method} achieved the highest NDCG@10 (${ndcgWinner.ndcg_at_10.toFixed(4)}), while ${SHORT_LABELS[recallWinner.method] || recallWinner.method} led Recall@10 (${recallWinner.recall_at_10.toFixed(4)}) and ${SHORT_LABELS[mrrWinner.method] || mrrWinner.method} led MRR@10 (${mrrWinner.mrr_at_10.toFixed(4)}).`,
  ];

  if (rrfRow && denseRow && bm25Row) {
    if (rrfRow.recall_at_10 >= Math.max(denseRow.recall_at_10, bm25Row.recall_at_10)) {
      parts.push(
        "Hybrid RRF improved candidate coverage (Recall@10) because fusing dense semantic matches with BM25 exact-term matches captures both paraphrased claims and literal biomedical terminology."
      );
    } else {
      parts.push(
        "Notice that on BEIR SciFact, equal-weight RRF did not beat the strongest single retriever on every metric—scientific claims often rely heavily on either exact terminology (BM25) or strong semantic similarity (BGE-small), so tuning fusion weights matters."
      );
    }
  }

  if (rerankRow && rrfRow) {
    if (rerankRow.ndcg_at_10 >= rrfRow.ndcg_at_10) {
      parts.push(
        `Cross-encoder re-ranking boosted NDCG@10 from ${rrfRow.ndcg_at_10.toFixed(4)} to ${rerankRow.ndcg_at_10.toFixed(4)} by jointly attending across query and abstract tokens to push true evidence higher.`
      );
    } else {
      parts.push(
        `Here the MS MARCO web-trained cross-encoder (${rerankRow.ndcg_at_10.toFixed(4)}) slightly trailed RRF (${rrfRow.ndcg_at_10.toFixed(4)}), showing honestly that general-domain re-rankers can underperform on specialized biomedical claims without domain fine-tuning.`
      );
    }
  }

  return parts.join(" ");
}

function buildLatencyInsight(results) {
  if (!results || results.length === 0) return "";
  const sorted = [...results].sort((a, b) => a.avg_latency_ms - b.avg_latency_ms);
  const fastest = sorted[0];
  const slowest = sorted[sorted.length - 1];
  const ratio =
    fastest.avg_latency_ms > 0
      ? (slowest.avg_latency_ms / fastest.avg_latency_ms).toFixed(1)
      : "1.0";

  return `${SHORT_LABELS[fastest.method] || fastest.method} was fastest at ${fastest.avg_latency_ms.toFixed(2)} ms/query because vector and inverted-index lookups run directly inside Qdrant in milliseconds. ${SHORT_LABELS[slowest.method] || slowest.method} took ${slowest.avg_latency_ms.toFixed(2)} ms/query (~${ratio}x slower) because the cross-encoder runs a full neural forward pass on every (query, candidate) pair at query time—which is why we cap re-rank depth instead of scoring the entire corpus.`;
}

function GroupedQualitySvgChart({ results }) {
  const chartWidth = 680;
  const chartHeight = 280;
  const padLeft = 48;
  const padRight = 20;
  const padTop = 24;
  const padBottom = 42;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;

  const groupWidth = plotW / Math.max(results.length, 1);
  const barWidth = Math.min(26, (groupWidth - 28) / 3);
  const metrics = [
    { key: "recall_at_10", label: "Recall@10", color: "#2563eb" },
    { key: "mrr_at_10", label: "MRR@10", color: "#10b981" },
    { key: "ndcg_at_10", label: "NDCG@10", color: "#f59e0b" },
  ];

  const yTicks = [0, 0.25, 0.5, 0.75, 1.0];

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        className="w-full min-w-[480px] h-auto"
        role="img"
        aria-label="Grouped bar chart of Recall@10, MRR@10, and NDCG@10"
      >
        {yTicks.map((tick) => {
          const y = padTop + plotH * (1 - tick);
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={chartWidth - padRight}
                y2={y}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
                strokeDasharray="4 4"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
              >
                {tick.toFixed(2)}
              </text>
            </g>
          );
        })}

        {results.map((row, groupIdx) => {
          const groupCenter = padLeft + groupWidth * (groupIdx + 0.5);
          const totalBarsWidth = barWidth * 3 + 8;
          const startX = groupCenter - totalBarsWidth / 2;

          return (
            <g key={row.method}>
              {metrics.map((m, mIdx) => {
                const val = Number(row[m.key] || 0);
                const clamped = Math.max(0, Math.min(1, val));
                const barH = clamped * plotH;
                const x = startX + mIdx * (barWidth + 4);
                const y = padTop + plotH - barH;

                return (
                  <g key={m.key}>
                    <rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={barH}
                      rx={4}
                      fill={m.color}
                    />
                    <text
                      x={x + barWidth / 2}
                      y={y - 5}
                      textAnchor="middle"
                      className="fill-slate-700 dark:fill-slate-300 text-[9px] font-mono"
                    >
                      {val.toFixed(3)}
                    </text>
                  </g>
                );
              })}

              <text
                x={groupCenter}
                y={chartHeight - 14}
                textAnchor="middle"
                className="fill-slate-700 dark:fill-slate-200 text-[11px] font-semibold"
              >
                {SHORT_LABELS[row.method] || row.method}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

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
  const valTrials = report.validation_trials || [];
  const maxLatency = Math.max(...results.map((r) => r.avg_latency_ms || 0), 1);

  const bestRecall = Math.max(...results.map((r) => r.recall_at_10 || 0));
  const bestMrr = Math.max(...results.map((r) => r.mrr_at_10 || 0));
  const bestNdcg = Math.max(...results.map((r) => r.ndcg_at_10 || 0));
  const bestLatency = Math.min(...results.map((r) => r.avg_latency_ms || Infinity));

  const qualityInsight = buildQualityInsight(results);
  const latencyInsight = buildLatencyInsight(results);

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

      {/* Held-Out Test Split Comparison Table */}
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
                  <td
                    className={`px-5 py-3 text-right font-mono ${
                      row.recall_at_10 === bestRecall
                        ? "font-bold text-blue-600 dark:text-blue-400"
                        : "text-slate-800 dark:text-slate-200"
                    }`}
                  >
                    {Number(row.recall_at_10).toFixed(4)}
                  </td>
                  <td
                    className={`px-5 py-3 text-right font-mono ${
                      row.mrr_at_10 === bestMrr
                        ? "font-bold text-emerald-600 dark:text-emerald-400"
                        : "text-slate-800 dark:text-slate-200"
                    }`}
                  >
                    {Number(row.mrr_at_10).toFixed(4)}
                  </td>
                  <td
                    className={`px-5 py-3 text-right font-mono ${
                      row.ndcg_at_10 === bestNdcg
                        ? "font-bold text-indigo-600 dark:text-indigo-400"
                        : "text-slate-800 dark:text-slate-200"
                    }`}
                  >
                    {Number(row.ndcg_at_10).toFixed(4)}
                  </td>
                  <td
                    className={`px-5 py-3 text-right font-mono ${
                      row.avg_latency_ms === bestLatency
                        ? "font-bold text-emerald-600 dark:text-emerald-400"
                        : "text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    {Number(row.avg_latency_ms).toFixed(2)} ms
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Charts + Written Insights */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Grouped Bar Chart: Retrieval Quality */}
        <Card className="p-5 flex flex-col justify-between space-y-4">
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Retrieval Quality Grouped Bar Chart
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

            <GroupedQualitySvgChart results={results} />
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
            <span className="font-semibold text-indigo-600 dark:text-indigo-400">
              Quality Insight:{" "}
            </span>
            {qualityInsight}
          </div>
        </Card>

        {/* Latency Comparison Bar Chart */}
        <Card className="p-5 flex flex-col justify-between space-y-4">
          <div>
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
                    <div className="h-6 w-full overflow-hidden rounded-md bg-slate-100 dark:bg-slate-800">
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

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
            <span className="font-semibold text-indigo-600 dark:text-indigo-400">
              Latency Insight:{" "}
            </span>
            {latencyInsight}
          </div>
        </Card>
      </div>

      {/* Optional Validation Tuning Trials */}
      {valTrials.length > 0 && (
        <Card className="overflow-hidden">
          <CardHeader
            title={`Validation Split Tuning Trials (${report.validation_split})`}
            subtitle="Used to select prefetch_limit and rerank_depth before touching the held-out test split"
          />
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-slate-800">
              <thead className="bg-slate-50 uppercase tracking-wide text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 text-right font-semibold">Prefetch</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Re-rank Depth</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Recall@10</th>
                  <th className="px-4 py-2.5 text-right font-semibold">MRR@10</th>
                  <th className="px-4 py-2.5 text-right font-semibold">NDCG@10</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Avg Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-900">
                {valTrials.map((trial, idx) => {
                  const isSelected =
                    trial.prefetch_limit === report.tuned_params?.prefetch_limit &&
                    trial.rerank_depth === report.tuned_params?.rerank_depth;
                  return (
                    <tr
                      key={idx}
                      className={
                        isSelected
                          ? "bg-indigo-50/70 dark:bg-indigo-950/40"
                          : "hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      }
                    >
                      <td className="px-4 py-2 text-right font-mono">{trial.prefetch_limit}</td>
                      <td className="px-4 py-2 text-right font-mono">{trial.rerank_depth}</td>
                      <td className="px-4 py-2 text-right font-mono">{Number(trial.recall_at_10).toFixed(4)}</td>
                      <td className="px-4 py-2 text-right font-mono">{Number(trial.mrr_at_10).toFixed(4)}</td>
                      <td className="px-4 py-2 text-right font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                        {Number(trial.ndcg_at_10).toFixed(4)}
                      </td>
                      <td className="px-4 py-2 text-right font-mono">{Number(trial.avg_latency_ms).toFixed(2)} ms</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </section>
  );
}
