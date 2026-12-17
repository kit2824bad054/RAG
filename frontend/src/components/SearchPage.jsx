import React, { useCallback, useEffect, useRef, useState } from "react";
import { searchTrace, submitFeedback } from "../api/client";
import BehindTheScenesPanel from "./BehindTheScenesPanel";
import ChunkModal from "./ChunkModal";
import ResultCard from "./ResultCard";
import { Card } from "./ui/Card";
import HelpTooltip from "./ui/HelpTooltip";
import { SkeletonCard } from "./ui/Skeleton";
import { useToast } from "./ui/ToastProvider";

const EXAMPLE_QUESTIONS = [
  "How does combined ranking find better answers?",
  "ERR_CONNECTION_REFUSED",
  "sentences expressing identical concepts using different vocabulary",
];

function formatSeconds(totalMs) {
  const sec = Number(totalMs || 0) / 1000;
  if (sec < 0.05) return "0.1";
  return sec.toFixed(1);
}

export default function SearchPage({
  documents = [],
  exampleRequest = null,
  focusNonce = 0,
}) {
  const toast = useToast();
  const inputRef = useRef(null);

  const [query, setQuery] = useState("");
  const [activeMode, setActiveMode] = useState("rerank");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [traceData, setTraceData] = useState(null);
  const [showBehindScenes, setShowBehindScenes] = useState(false);
  const [modalItem, setModalItem] = useState(null);
  const [feedbackMap, setFeedbackMap] = useState({});

  useEffect(() => {
    if (focusNonce > 0) {
      inputRef.current?.focus();
    }
  }, [focusNonce]);

  const runSearch = useCallback(
    async (targetQuery, targetMode = "rerank") => {
      const trimmed = targetQuery.trim();
      if (!trimmed) {
        setError("Please type a question or keyword to search.");
        return;
      }

      setLoading(true);
      setError("");
      setActiveMode(targetMode);
      try {
        const data = await searchTrace({
          query: trimmed,
          limit: 5,
        });
        setTraceData(data);
      } catch (err) {
        const msg = err.message || "Could not complete your search.";
        setError(msg);
        toast.error(msg);
      } finally {
        setLoading(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    if (exampleRequest?.query) {
      const targetMode = exampleRequest.mode || "rerank";
      setQuery(exampleRequest.query);
      runSearch(exampleRequest.query, targetMode);
    }
  }, [exampleRequest?.nonce, exampleRequest?.query, exampleRequest?.mode, runSearch]);

  function handleSubmit(event) {
    event.preventDefault();
    runSearch(query, "rerank");
  }

  async function handleFeedback(chunkId, label) {
    const activeQuery = traceData?.query || query.trim();
    if (!activeQuery) return;
    try {
      await submitFeedback({
        query: activeQuery,
        chunk_id: chunkId,
        label,
        mode: activeMode,
      });
      setFeedbackMap((prev) => ({ ...prev, [chunkId]: label }));
      toast.success("Thanks! Your feedback was saved.");
    } catch {
      toast.error("Could not save feedback right now.");
    }
  }

  function getResultsForMode() {
    if (!traceData) return [];
    if (activeMode === "dense") return traceData.dense_results || [];
    if (activeMode === "bm25") return traceData.bm25_results || [];
    if (activeMode === "hybrid") return (traceData.rrf_results || []).slice(0, 5);
    return traceData.reranked_results || [];
  }

  const results = getResultsForMode();
  const uniqueDocCount = new Set(results.map((r) => r.document_id)).size;
  const elapsedSeconds = formatSeconds(traceData?.stage_latencies_ms?.total_ms);

  return (
    <section className="space-y-8 py-2">
      {/* One Big Search Box + 3 Clickable Example Questions */}
      <Card className="p-6 sm:p-8">
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label
              htmlFor="main-search-input"
              className="block text-xl font-bold text-slate-900 dark:text-white"
            >
              What are you looking for?
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                role="switch"
                aria-checked={showBehindScenes}
                onClick={() => setShowBehindScenes((prev) => !prev)}
                className="inline-flex items-center gap-2.5 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-sm font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50/60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-600"
              >
                <span>Show behind the scenes</span>
                <span
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    showBehindScenes
                      ? "bg-indigo-600"
                      : "bg-slate-300 dark:bg-slate-600"
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                      showBehindScenes ? "translate-x-4" : "translate-x-1"
                    }`}
                  />
                </span>
              </button>
              <HelpTooltip
                align="right"
                label="What does Show behind the scenes do?"
                text="Turn this ON to see all 4 steps our system used—Meaning match, Exact word match, Combined ranking, and Best-answer check—along with their speed in milliseconds."
              />
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              id="main-search-input"
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ask a question in your own words, or type an exact name or code..."
              className="flex-1 rounded-2xl border border-slate-300 bg-white px-5 py-4 text-lg text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-indigo-900"
            />
            <button
              type="submit"
              disabled={loading}
              className="rounded-2xl bg-indigo-600 px-8 py-4 text-lg font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {loading ? "Searching..." : "Search"}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Example questions:
            </span>
            {EXAMPLE_QUESTIONS.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => {
                  setQuery(example);
                  runSearch(example, "rerank");
                }}
                className="rounded-full border border-slate-200 bg-slate-50 px-4 py-1.5 text-sm font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-600 dark:hover:bg-indigo-950/60"
              >
                {example}
              </button>
            ))}
          </div>
        </form>
      </Card>

      {/* Error State */}
      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-base text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Loading State */}
      {loading && (
        <div className="space-y-4">
          <p className="text-base font-medium text-slate-600 dark:text-slate-300">
            Checking your documents for the best matching sections...
          </p>
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      )}

      {/* Friendly Empty State (Before First Search) */}
      {!loading && !traceData && !error && (
        <>
          {showBehindScenes && (
            <BehindTheScenesPanel
              traceData={null}
              onSelectSection={setModalItem}
            />
          )}
          <Card className="border-dashed p-10 text-center space-y-3">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Type a question above to get started
            </h2>
            <p className="mx-auto max-w-lg text-base leading-relaxed text-slate-600 dark:text-slate-400">
              {documents.length === 0
                ? "You don't have any files uploaded yet. Visit My Documents to add PDF or text files, or click 'Try a sample' on the Home tab."
                : `We will search across your ${documents.length} uploaded ${
                    documents.length === 1 ? "document" : "documents"
                  } and highlight the best sections for you.`}
            </p>
          </Card>
        </>
      )}

      {/* Results & Summary */}
      {!loading && traceData && (
        <div className="space-y-5">
          {results.length === 0 ? (
            <>
              {showBehindScenes && (
                <BehindTheScenesPanel
                  traceData={traceData}
                  onSelectSection={setModalItem}
                />
              )}
              <Card className="border-dashed p-8 sm:p-10 space-y-4">
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                  No matching sections found for "{traceData.query}"
                </h2>
                <p className="text-base text-slate-600 dark:text-slate-300">
                  Here are a few things you can try:
                </p>
                <ul className="list-disc pl-6 space-y-2 text-base text-slate-600 dark:text-slate-300">
                  <li>Use simpler or fewer words in your question.</li>
                  <li>Double-check the spelling of names, codes, or numbers.</li>
                  <li>Make sure the file you need is uploaded in <strong>My Documents</strong>.</li>
                </ul>
              </Card>
            </>
          ) : (
            <>
              <p className="text-base font-medium text-slate-700 dark:text-slate-200">
                Found <strong>{results.length}</strong> relevant{" "}
                {results.length === 1 ? "section" : "sections"} in{" "}
                <strong>{uniqueDocCount}</strong>{" "}
                {uniqueDocCount === 1 ? "document" : "documents"} in{" "}
                <strong>{elapsedSeconds} seconds</strong>.
              </p>

              {showBehindScenes && (
                <BehindTheScenesPanel
                  traceData={traceData}
                  onSelectSection={setModalItem}
                />
              )}

              <div className="space-y-4">
                {results.map((item, idx) => (
                  <ResultCard
                    key={`${item.chunk_id}-${idx}`}
                    item={item}
                    position={idx + 1}
                    query={traceData.query}
                    mode={activeMode}
                    onShowFullSection={setModalItem}
                    onFeedback={handleFeedback}
                    currentFeedback={feedbackMap[item.chunk_id]}
                  />
                ))}
              </div>
            </>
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
