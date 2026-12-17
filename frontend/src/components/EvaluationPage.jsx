import React, { useEffect, useState } from "react";
import { getMetrics } from "../api/client";
import { Card } from "./ui/Card";
import HelpTooltip from "./ui/HelpTooltip";
import { SkeletonCard } from "./ui/Skeleton";

const PLAIN_METHOD_LABELS = {
  dense: "Meaning match",
  bm25: "Exact word match",
  hybrid_rrf: "Combined ranking",
  hybrid_rerank: "Combined ranking + best-answer check",
};

const METHOD_BAR_COLORS = {
  dense: "bg-indigo-500",
  bm25: "bg-emerald-500",
  hybrid_rrf: "bg-amber-500",
  hybrid_rerank: "bg-violet-600",
};

function buildFoundOftenSentence(results) {
  if (!results || results.length === 0) return "";
  const sorted = [...results].sort(
    (a, b) => Number(b.recall_at_10 || 0) - Number(a.recall_at_10 || 0)
  );
  const top = sorted[0];
  const topPct = Math.round(Number(top.recall_at_10 || 0) * 100);
  const name = PLAIN_METHOD_LABELS[top.method] || top.method;
  return `${name} found the right answer most often (in ${topPct}% of test questions).`;
}

function buildTopSpotSentence(results) {
  if (!results || results.length === 0) return "";
  const sorted = [...results].sort(
    (a, b) => Number(b.ndcg_at_10 || 0) - Number(a.ndcg_at_10 || 0)
  );
  const top = sorted[0];
  const topPct = Math.round(Number(top.ndcg_at_10 || 0) * 100);
  const name = PLAIN_METHOD_LABELS[top.method] || top.method;
  return `${name} placed the best answer closest to the #1 spot overall (${topPct}% ranking score).`;
}

function buildSpeedSentence(results) {
  if (!results || results.length === 0) return "";
  const sorted = [...results].sort(
    (a, b) => Number(a.avg_latency_ms || 0) - Number(b.avg_latency_ms || 0)
  );
  const fastest = sorted[0];
  const slowest = sorted[sorted.length - 1];
  const fastestName = PLAIN_METHOD_LABELS[fastest.method] || fastest.method;
  const slowestName = PLAIN_METHOD_LABELS[slowest.method] || slowest.method;
  return `${fastestName} was fastest at ${Number(fastest.avg_latency_ms).toFixed(0)} ms, while ${slowestName} took ${Number(slowest.avg_latency_ms).toFixed(0)} ms because it reads the top candidates more carefully.`;
}

function SimplePercentageChart({ results, metricKey }) {
  const maxVal = Math.max(
    ...results.map((r) => Number(r[metricKey] || 0) * 100),
    1
  );

  return (
    <div className="space-y-4">
      {results.map((row) => {
        const pct = Math.round(Number(row[metricKey] || 0) * 100);
        const widthPct = Math.max(6, (pct / Math.max(maxVal, 100)) * 100);
        const color = METHOD_BAR_COLORS[row.method] || "bg-slate-500";
        const label = PLAIN_METHOD_LABELS[row.method] || row.method;

        return (
          <div key={row.method} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                {label}
              </span>
              <span className="font-bold tabular-nums text-slate-900 dark:text-white">
                {pct}%
              </span>
            </div>
            <div className="h-6 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className={`h-full rounded-full transition-all duration-500 ${color}`}
                style={{ width: `${widthPct}%` }}
              />
            </div>
          </div>
        );
      })}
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
      setError(err.message || "Could not load evaluation results.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchMetrics();
  }, []);

  if (loading) {
    return (
      <div className="space-y-4 py-2">
        <SkeletonCard lines={2} />
        <SkeletonCard lines={4} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-base text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
        {error}
      </div>
    );
  }

  if (!metricsData?.available || !metricsData?.report) {
    return (
      <Card className="border-dashed p-10 text-center space-y-4">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Test Results Not Saved Yet
        </h1>
        <p className="mx-auto max-w-lg text-base leading-relaxed text-slate-600 dark:text-slate-300">
          Once you run the benchmark test script on your computer, this page will
          automatically draw simple charts comparing how often each search method finds
          the right answer.
        </p>
        <div className="pt-2">
          <code className="inline-block rounded-xl bg-slate-900 px-4 py-2.5 text-sm text-slate-100 dark:bg-slate-950">
            .\.venv\Scripts\python.exe evaluate_scifact.py
          </code>
        </div>
      </Card>
    );
  }

  const report = metricsData.report;
  const results = report.test_results || [];
  const maxLatency = Math.max(
    ...results.map((r) => Number(r.avg_latency_ms || 0)),
    1
  );

  return (
    <div className="space-y-8 py-2">
      {/* Friendly Page Header */}
      <Card className="p-7 sm:p-9">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl dark:text-white">
              How well does each search method perform?
            </h1>
            <p className="text-base leading-relaxed text-slate-600 dark:text-slate-300">
              We tested all 4 search approaches on {report.test_queries} real
              questions across {report.corpus_size} scientific articles to see which
              finds the right answer most reliably.
            </p>
          </div>
          <button
            type="button"
            onClick={fetchMetrics}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Refresh results
          </button>
        </div>
      </Card>

      {/* Chart 1: How often each method found the right answer */}
      <Card className="p-6 sm:p-8 space-y-5">
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            How often the right answer appeared in the top results
          </h2>
          <HelpTooltip
            label="What this chart measures"
            text="Shows the percentage of test questions where the true answer was included among the top 10 returned sections. Higher is better."
          />
        </div>

        <SimplePercentageChart results={results} metricKey="recall_at_10" />

        <p className="rounded-xl border border-indigo-100 bg-indigo-50/70 px-4 py-3 text-base font-medium text-slate-800 dark:border-indigo-900/50 dark:bg-indigo-950/40 dark:text-slate-100">
          {buildFoundOftenSentence(results)}
        </p>
      </Card>

      {/* Chart 2: Ranking order quality */}
      <Card className="p-6 sm:p-8 space-y-5">
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            How close the best answer was to the #1 spot
          </h2>
          <HelpTooltip
            label="What ranking score measures"
            text="Rewards methods that put the right answer at position #1 or #2 instead of burying it at position #9 or #10. Higher is better."
          />
        </div>

        <SimplePercentageChart results={results} metricKey="ndcg_at_10" />

        <p className="rounded-xl border border-violet-100 bg-violet-50/70 px-4 py-3 text-base font-medium text-slate-800 dark:border-violet-900/50 dark:bg-violet-950/40 dark:text-slate-100">
          {buildTopSpotSentence(results)}
        </p>
      </Card>

      {/* Chart 3: Speed */}
      <Card className="p-6 sm:p-8 space-y-5">
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Average speed per question
          </h2>
          <HelpTooltip
            label="What speed measures"
            text="How many milliseconds each method takes on average to answer one question (1000 ms = 1 second). Shorter bars are faster."
          />
        </div>

        <div className="space-y-4">
          {results.map((row) => {
            const ms = Number(row.avg_latency_ms || 0);
            const widthPct = Math.max(6, (ms / maxLatency) * 100);
            const color = METHOD_BAR_COLORS[row.method] || "bg-slate-500";
            const label = PLAIN_METHOD_LABELS[row.method] || row.method;

            return (
              <div key={row.method} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    {label}
                  </span>
                  <span className="font-bold tabular-nums text-slate-900 dark:text-white">
                    {ms.toFixed(0)} ms
                  </span>
                </div>
                <div className="h-6 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${color}`}
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-base font-medium text-slate-800 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-100">
          {buildSpeedSentence(results)}
        </p>
      </Card>
    </div>
  );
}
