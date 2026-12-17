import React, { useCallback, useEffect, useState } from "react";
import { getHistory, getStats } from "../api/client";
import { Card, CardHeader } from "./ui/Card";
import { SkeletonCard, SkeletonTable } from "./ui/Skeleton";
import { useToast } from "./ui/ToastProvider";

const MODE_COLORS = {
  dense: "bg-blue-600",
  bm25: "bg-sky-500",
  hybrid: "bg-violet-600",
  rerank: "bg-indigo-600",
  trace: "bg-emerald-600",
  compare: "bg-amber-500",
};

function aggregateLatencyByMode(items) {
  const buckets = new Map();
  items.forEach((item) => {
    const mode = item.mode || "unknown";
    const entry = buckets.get(mode) || { mode, count: 0, totalMs: 0 };
    entry.count += 1;
    entry.totalMs += Number(item.latency_ms || 0);
    buckets.set(mode, entry);
  });

  return Array.from(buckets.values())
    .map((b) => ({
      mode: b.mode,
      count: b.count,
      avgLatencyMs: b.count > 0 ? b.totalMs / b.count : 0,
    }))
    .sort((a, b) => b.count - a.count);
}

function aggregateTopQueries(items) {
  const map = new Map();
  items.forEach((item) => {
    const key = (item.query || "").trim().toLowerCase();
    if (!key) return;
    const entry = map.get(key) || {
      query: item.query.trim(),
      count: 0,
      totalMs: 0,
      lastMode: item.mode,
      lastSeen: item.created_at,
    };
    entry.count += 1;
    entry.totalMs += Number(item.latency_ms || 0);
    map.set(key, entry);
  });

  return Array.from(map.values())
    .map((q) => ({
      ...q,
      avgLatencyMs: q.count > 0 ? q.totalMs / q.count : 0,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);
}

export default function DashboardPage() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [stats, setStats] = useState(null);
  const [history, setHistory] = useState(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [statsRes, historyRes] = await Promise.all([
        getStats(),
        getHistory(),
      ]);
      setStats(statsRes);
      setHistory(historyRes);
    } catch (err) {
      const msg = err.message || "Failed to load dashboard data.";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading && !stats && !history) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <SkeletonCard lines={1} />
          <SkeletonCard lines={1} />
          <SkeletonCard lines={1} />
          <SkeletonCard lines={1} />
        </div>
        <SkeletonCard lines={4} />
      </div>
    );
  }

  if (error && !stats && !history) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
        {error}
      </div>
    );
  }

  const items = history?.items || [];
  const feedbackSummary = history?.feedback_summary || {
    total_feedback: 0,
    total_up: 0,
    total_down: 0,
    overall_up_rate: 0,
    by_mode: [],
  };

  const latencyByMode = aggregateLatencyByMode(items);
  const maxModeLatency = Math.max(
    ...latencyByMode.map((m) => m.avgLatencyMs),
    1
  );
  const topQueries = aggregateTopQueries(items);

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            System Dashboard
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Live metrics from Qdrant (/stats) and SQLite query/feedback logs (/history)
          </p>
        </div>
        <button
          type="button"
          onClick={loadDashboard}
          disabled={loading}
          className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {loading ? "Refreshing..." : "Refresh Dashboard"}
        </button>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Total Documents
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            {stats?.documents_count ?? 0}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Collection: {stats?.collection_name ?? "-"}
          </div>
        </Card>

        <Card className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Total Chunks
          </div>
          <div className="mt-1 text-2xl font-bold text-indigo-600 dark:text-indigo-400">
            {stats?.chunks_count ?? 0}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {stats?.vectors?.dense?.size ?? 384}d dense + BM25 sparse
          </div>
        </Card>

        <Card className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Searches Done
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            {history?.total_searches ?? history?.total ?? 0}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Showing last {items.length} in history
          </div>
        </Card>

        <Card className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Thumbs-Up Rate
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {feedbackSummary.total_feedback > 0
              ? `${feedbackSummary.overall_up_rate}%`
              : "—"}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {feedbackSummary.total_up} 👍 / {feedbackSummary.total_down} 👎 ({feedbackSummary.total_feedback} total)
          </div>
        </Card>
      </div>

      {/* Charts Row: Avg Latency per Mode + Feedback Summary per Mode */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Average Latency per Mode */}
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Average Latency per Mode (ms)
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Computed across your last {items.length} recorded searches
          </p>

          {latencyByMode.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No searches logged yet. Run a query in Search or Compare to populate latency stats.
            </div>
          ) : (
            <div className="mt-4 space-y-3.5">
              {latencyByMode.map((row) => {
                const widthPct = Math.max(
                  4,
                  (row.avgLatencyMs / maxModeLatency) * 100
                );
                return (
                  <div key={row.mode} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold uppercase text-slate-700 dark:text-slate-300">
                        {row.mode}{" "}
                        <span className="font-normal lowercase text-slate-400">
                          ({row.count} {row.count === 1 ? "run" : "runs"})
                        </span>
                      </span>
                      <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {row.avgLatencyMs.toFixed(1)} ms
                      </span>
                    </div>
                    <div className="h-4 w-full overflow-hidden rounded-md bg-slate-100 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-md ${
                          MODE_COLORS[row.mode] || "bg-indigo-600"
                        }`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Feedback Summary (Thumbs-Up Rate per Mode) */}
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Feedback Summary (Thumbs-Up Rate per Mode)
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Percentage of positive (👍) ratings stored in SQLite
          </p>

          {feedbackSummary.by_mode.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No feedback submitted yet. Rate results with 👍 / 👎 on the Search page.
            </div>
          ) : (
            <div className="mt-4 space-y-3.5">
              {feedbackSummary.by_mode.map((fb) => (
                <div key={fb.mode} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold uppercase text-slate-700 dark:text-slate-300">
                      {fb.mode}{" "}
                      <span className="font-normal lowercase text-slate-400">
                        ({fb.up} 👍 · {fb.down} 👎)
                      </span>
                    </span>
                    <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                      {fb.up_rate.toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-4 w-full overflow-hidden rounded-md bg-rose-100 dark:bg-rose-950/60">
                    <div
                      className="h-full rounded-md bg-emerald-500"
                      style={{ width: `${Math.max(0, Math.min(100, fb.up_rate))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Most Searched Queries + Qdrant Vector Config */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="overflow-hidden lg:col-span-2">
          <CardHeader
            title="Most Searched Queries"
            subtitle="Top repeated queries across recent search history"
          />
          {loading && items.length === 0 ? (
            <SkeletonTable rows={4} />
          ) : topQueries.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No query history recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs sm:text-sm dark:divide-slate-800">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold">Query</th>
                    <th className="px-4 py-3 text-center font-semibold">Count</th>
                    <th className="px-4 py-3 text-center font-semibold">Last Mode</th>
                    <th className="px-4 py-3 text-right font-semibold">Avg Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-900">
                  {topQueries.map((q) => (
                    <tr key={q.query} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100 max-w-xs truncate">
                        {q.query}
                      </td>
                      <td className="px-4 py-3 text-center font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                        {q.count}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {q.lastMode}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-slate-300">
                        {q.avgLatencyMs.toFixed(1)} ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Qdrant Collection & Models
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Active index metadata from /stats
            </p>
          </div>

          <dl className="space-y-3 text-xs">
            <div className="flex justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
              <dt className="text-slate-500 dark:text-slate-400">Status</dt>
              <dd className="font-semibold text-emerald-600 dark:text-emerald-400">
                {stats?.collection_status || "-"}
              </dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
              <dt className="text-slate-500 dark:text-slate-400">Dense Vector</dt>
              <dd className="font-mono text-right text-slate-800 dark:text-slate-200">
                {stats?.vectors?.dense?.size ?? 384}d ({stats?.vectors?.dense?.distance ?? "Cosine"})
              </dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
              <dt className="text-slate-500 dark:text-slate-400">Dense Model</dt>
              <dd className="font-mono text-right text-slate-800 dark:text-slate-200">
                {stats?.vectors?.dense?.model}
              </dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
              <dt className="text-slate-500 dark:text-slate-400">Sparse Vector</dt>
              <dd className="font-mono text-right text-slate-800 dark:text-slate-200">
                {stats?.vectors?.sparse?.model} ({stats?.vectors?.sparse?.modifier})
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">Re-ranker</dt>
              <dd className="font-mono text-right text-slate-800 dark:text-slate-200">
                {stats?.reranker_model}
              </dd>
            </div>
          </dl>
        </Card>
      </div>
    </section>
  );
}
