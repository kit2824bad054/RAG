import React, { useCallback, useEffect, useRef, useState } from "react";
import { getHistory, searchTrace, submitFeedback } from "../api/client";
import ChunkModal from "./ChunkModal";
import ResultCard from "./ResultCard";
import { Card } from "./ui/Card";
import { SkeletonCard } from "./ui/Skeleton";
import { useToast } from "./ui/ToastProvider";

const MODES = [
  { id: "dense", label: "Dense", desc: "BGE-small semantic" },
  { id: "bm25", label: "BM25", desc: "Sparse keyword + IDF" },
  { id: "hybrid", label: "Hybrid", desc: "Dense + BM25 via RRF" },
  { id: "rerank", label: "Hybrid + Re-rank", desc: "RRF + Cross-Encoder" },
];

const EXAMPLE_CHIPS = [
  {
    label: "RRF Fusion",
    query: "How does RRF combine keyword and meaning search?",
    mode: "rerank",
  },
  {
    label: "Exact Code",
    query: "ERR_CONNECTION_REFUSED",
    mode: "rerank",
  },
  {
    label: "Paraphrase (Dense)",
    query: "sentences expressing identical concepts using different vocabulary",
    mode: "dense",
  },
  {
    label: "Model ID (BM25)",
    query: "Xenova/ms-marco-MiniLM-L-6-v2",
    mode: "bm25",
  },
];

const TRACE_STAGES = [
  { key: "dense_results", latencyKey: "dense_ms", title: "1. Dense", color: "bg-blue-600" },
  { key: "bm25_results", latencyKey: "bm25_ms", title: "2. BM25", color: "bg-sky-500" },
  { key: "rrf_results", latencyKey: "rrf_ms", title: "3. RRF Fusion", color: "bg-violet-600" },
  { key: "reranked_results", latencyKey: "rerank_ms", title: "4. Cross-Encoder", color: "bg-indigo-600" },
];

function downloadBlob(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function csvEscape(value) {
  const str = value === null || value === undefined ? "" : String(value);
  return `"${str.replace(/"/g, '""')}"`;
}

export default function SearchPage({
  documents = [],
  exampleRequest = null,
  focusNonce = 0,
}) {
  const toast = useToast();
  const searchInputRef = useRef(null);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState("rerank");
  const [limit, setLimit] = useState(5);
  const [fileFilter, setFileFilter] = useState("");
  const [pageFilter, setPageFilter] = useState("");
  const [viewTab, setViewTab] = useState("results"); // "results" | "trace"

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [traceData, setTraceData] = useState(null);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyItems, setHistoryItems] = useState([]);
  const [modalItem, setModalItem] = useState(null);
  const [feedbackMap, setFeedbackMap] = useState({});

  const loadHistory = useCallback(async () => {
    try {
      const res = await getHistory();
      setHistoryItems(res.items || []);
    } catch {
      // Ignore silent history fetch failures if backend is offline
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (focusNonce > 0) {
      searchInputRef.current?.focus();
    }
  }, [focusNonce]);

  useEffect(() => {
    if (!historyOpen) return;
    function onKey(e) {
      if (e.key === "Escape") setHistoryOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [historyOpen]);

  const runTraceSearch = useCallback(
    async (targetQuery, targetLimit, targetFile, targetPage) => {
      const trimmed = targetQuery.trim();
      if (!trimmed) {
        setError("Please enter a search query.");
        toast.error("Please enter a search query.");
        return;
      }

      setLoading(true);
      setError("");
      setHistoryOpen(false);
      try {
        const filters = {};
        if (targetFile) filters.file_name = targetFile;
        if (targetPage && Number(targetPage) >= 1) filters.page = Number(targetPage);

        const data = await searchTrace({
          query: trimmed,
          limit: Number(targetLimit),
          filters: Object.keys(filters).length > 0 ? filters : null,
        });
        setTraceData(data);
        loadHistory();
      } catch (err) {
        const msg = err.message || "Search trace failed.";
        setError(msg);
        toast.error(msg);
      } finally {
        setLoading(false);
      }
    },
    [loadHistory, toast]
  );

  useEffect(() => {
    if (exampleRequest?.query) {
      const targetMode = exampleRequest.mode || "rerank";
      setQuery(exampleRequest.query);
      setMode(targetMode);
      runTraceSearch(exampleRequest.query, limit, fileFilter, pageFilter);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exampleRequest?.nonce]);

  function handleSubmit(event) {
    event.preventDefault();
    runTraceSearch(query, limit, fileFilter, pageFilter);
  }

  function handleChipClick(chip) {
    setQuery(chip.query);
    setMode(chip.mode);
    runTraceSearch(chip.query, limit, fileFilter, pageFilter);
  }

  function handleHistorySelect(entry) {
    const chosenMode = MODES.some((m) => m.id === entry.mode)
      ? entry.mode
      : "rerank";
    setQuery(entry.query);
    setMode(chosenMode);
    setHistoryOpen(false);
    runTraceSearch(entry.query, limit, fileFilter, pageFilter);
  }

  async function handleFeedback(chunkId, label) {
    const activeQuery = traceData?.query || query.trim();
    if (!activeQuery) return;
    try {
      await submitFeedback({ query: activeQuery, chunk_id: chunkId, label, mode });
      setFeedbackMap((prev) => ({ ...prev, [chunkId]: label }));
      toast.success(
        label === "up"
          ? "Saved thumbs-up feedback to SQLite."
          : "Saved thumbs-down feedback to SQLite."
      );
    } catch (err) {
      toast.error(err.message || "Failed to save feedback.");
    }
  }

  function getActiveResults() {
    if (!traceData) return [];
    if (mode === "dense") return traceData.dense_results || [];
    if (mode === "bm25") return traceData.bm25_results || [];
    if (mode === "hybrid") return (traceData.rrf_results || []).slice(0, limit);
    return traceData.reranked_results || [];
  }

  const activeResults = getActiveResults();

  function handleExportJSON() {
    if (!traceData) return;
    const payload = {
      query: traceData.query,
      mode,
      applied_settings: traceData.applied_settings,
      stage_latencies_ms: traceData.stage_latencies_ms,
      results: activeResults,
    };
    downloadBlob(
      JSON.stringify(payload, null, 2),
      `search-results-${mode}.json`,
      "application/json"
    );
    toast.info(`Exported ${activeResults.length} results as JSON.`);
  }

  function handleExportCSV() {
    if (!traceData) return;
    const headers = [
      "rank",
      "file_name",
      "page",
      "chunk_number",
      "score",
      "dense_rank",
      "bm25_rank",
      "rrf_score",
      "rerank_score",
      "matched_terms",
      "text",
    ];
    const rows = activeResults.map((item) => [
      item.new_rank ?? item.rrf_rank ?? item.rank,
      item.file_name,
      item.page,
      item.chunk_number,
      item.rerank_score ?? item.rrf_score ?? item.score,
      item.dense_rank ?? "",
      item.bm25_rank ?? "",
      item.rrf_score ?? "",
      item.rerank_score ?? "",
      (item.matched_terms || []).join("; "),
      item.text,
    ]);
    const csv = [
      headers.map(csvEscape).join(","),
      ...rows.map((r) => r.map(csvEscape).join(",")),
    ].join("\n");

    downloadBlob(csv, `search-results-${mode}.csv`, "text/csv;charset=utf-8;");
    toast.info(`Exported ${activeResults.length} results as CSV.`);
  }

  const latencies = traceData?.stage_latencies_ms || {};
  const maxStageMs = Math.max(
    latencies.dense_ms || 0,
    latencies.bm25_ms || 0,
    latencies.rrf_ms || 0,
    latencies.rerank_ms || 0,
    1
  );

  return (
    <section className="space-y-6">
      <Card className="p-5">
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Search Input + History Dropdown */}
          <div className="relative flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <label htmlFor="search-query-input" className="sr-only">
                Search query
              </label>
              <input
                id="search-query-input"
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ask a question or search an exact code (press / to focus)..."
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 pr-28 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-indigo-900"
              />
              <button
                type="button"
                onClick={() => setHistoryOpen((prev) => !prev)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                History ({historyItems.length})
              </button>

              {historyOpen && (
                <div className="absolute left-0 right-0 top-full z-30 mt-2 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <span>Recent Searches</span>
                    <button
                      type="button"
                      onClick={() => setHistoryOpen(false)}
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      Close
                    </button>
                  </div>
                  {historyItems.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      No searches recorded yet.
                    </div>
                  ) : (
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                      {historyItems.map((h) => (
                        <li key={h.id}>
                          <button
                            type="button"
                            onClick={() => handleHistorySelect(h)}
                            className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800/60"
                          >
                            <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                              {h.query}
                            </span>
                            <span className="shrink-0 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {h.mode} · {h.latency_ms}ms
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Tracing..." : "Search"}
            </button>
          </div>

          {/* Example Query Chips */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Try:
            </span>
            {EXAMPLE_CHIPS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => handleChipClick(chip)}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-indigo-600 dark:hover:bg-indigo-950/60 dark:hover:text-indigo-300"
              >
                {chip.label}
              </button>
            ))}
          </div>

          {/* Mode Selector + File & Page Filters + Top K */}
          <div className="grid grid-cols-1 gap-4 pt-1 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Display Mode (Full Trace Runs All 4)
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
                          ? "border-indigo-600 bg-indigo-50 text-indigo-900 ring-1 ring-indigo-600 dark:border-indigo-500 dark:bg-indigo-950/70 dark:text-indigo-200"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
                      }`}
                    >
                      <div className="text-xs font-semibold">{m.label}</div>
                      <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {m.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 lg:col-span-5">
              <div>
                <label htmlFor="search-file-filter" className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  File Filter
                </label>
                <select
                  id="search-file-filter"
                  value={fileFilter}
                  onChange={(e) => setFileFilter(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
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
                <label htmlFor="search-page-filter" className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Page
                </label>
                <input
                  id="search-page-filter"
                  type="number"
                  min="1"
                  value={pageFilter}
                  onChange={(e) => setPageFilter(e.target.value)}
                  placeholder="Any"
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="search-top-k" className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Top K
                </label>
                <select
                  id="search-top-k"
                  value={limit}
                  onChange={(e) => setLimit(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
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
      </Card>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading && (
        <div className="space-y-3">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      )}

      {!loading && !traceData && !error && (
        <Card className="border-dashed p-8 text-center">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Ready to Search & Trace
          </h3>
          <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Enter a question or click one of the example chips above to inspect Dense, BM25,
            RRF Fusion, and Cross-Encoder stages side by side.{" "}
            {documents.length === 0 && (
              <span>
                You currently have <strong>0</strong> indexed documents — upload files in{" "}
                <strong>Documents</strong> first.
              </span>
            )}
          </p>
        </Card>
      )}

      {!loading && traceData && (
        <div className="space-y-4">
          {/* Sub-Tabs & Export Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setViewTab("results")}
                className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
                  viewTab === "results"
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                }`}
              >
                Results ({activeResults.length})
              </button>
              <button
                type="button"
                onClick={() => setViewTab("trace")}
                className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
                  viewTab === "trace"
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                }`}
              >
                Pipeline Trace ({latencies.total_ms ?? 0} ms)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportJSON}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Export JSON
              </button>
              <button
                type="button"
                onClick={handleExportCSV}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Export CSV
              </button>
            </div>
          </div>

          {viewTab === "results" ? (
            activeResults.length === 0 ? (
              <Card className="border-dashed p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No matching chunks found for the current filters/mode.
              </Card>
            ) : (
              <div className="space-y-3">
                {activeResults.map((item) => (
                  <ResultCard
                    key={`${item.chunk_id}-${item.new_rank ?? item.rrf_rank ?? item.rank}`}
                    item={item}
                    query={traceData.query}
                    showExplain
                    appliedSettings={traceData.applied_settings}
                    onViewFullChunk={setModalItem}
                    onFeedback={handleFeedback}
                    currentFeedback={feedbackMap[item.chunk_id]}
                  />
                ))}
              </div>
            )
          ) : (
            <div className="space-y-5">
              {/* Stage Latency Bar Chart */}
              <Card className="p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Stage-by-Stage Latency Breakdown
                  </h3>
                  <span className="rounded-full bg-indigo-50 px-3 py-1 font-mono text-xs font-semibold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                    Total: {latencies.total_ms ?? 0} ms
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {TRACE_STAGES.map((stage) => {
                    const ms = latencies[stage.latencyKey] || 0;
                    const widthPct = Math.max(4, (ms / maxStageMs) * 100);
                    return (
                      <div key={stage.key} className="space-y-1.5">
                        <div className="flex justify-between text-xs">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">
                            {stage.title}
                          </span>
                          <span className="font-mono text-slate-600 dark:text-slate-400">
                            {ms.toFixed(2)} ms
                          </span>
                        </div>
                        <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className={`h-full rounded-full ${stage.color}`}
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>

              {/* 4-Column Pipeline Trace */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
                {TRACE_STAGES.map((stage) => {
                  const stageList =
                    stage.key === "rrf_results"
                      ? (traceData.rrf_results || []).slice(0, limit)
                      : traceData[stage.key] || [];
                  const ms = latencies[stage.latencyKey] || 0;

                  return (
                    <div
                      key={stage.key}
                      className="flex flex-col rounded-2xl border border-slate-200 bg-slate-100/70 p-3 dark:border-slate-800 dark:bg-slate-900/50"
                    >
                      <div className="mb-3 flex items-center justify-between rounded-xl bg-white p-3 shadow-sm dark:bg-slate-900">
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                          {stage.title}
                        </h4>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {ms.toFixed(1)} ms
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        {stageList.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                            No candidates.
                          </div>
                        ) : (
                          stageList.map((item) => (
                            <ResultCard
                              key={`${stage.key}-${item.chunk_id}-${item.new_rank ?? item.rrf_rank ?? item.rank}`}
                              item={item}
                              query={traceData.query}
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
        </div>
      )}

      {modalItem && (
        <ChunkModal
          item={modalItem}
          query={traceData?.query || query}
          currentFeedback={feedbackMap[modalItem.chunk_id]}
          onFeedback={handleFeedback}
          onClose={() => setModalItem(null)}
        />
      )}
    </section>
  );
}
