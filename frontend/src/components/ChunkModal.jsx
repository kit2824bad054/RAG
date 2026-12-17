import React, { useEffect, useState } from "react";
import { getDocumentChunks } from "../api/client";
import { useToast } from "./ui/ToastProvider";

export default function ChunkModal({
  item,
  query,
  currentFeedback,
  onFeedback,
  onClose,
}) {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [docData, setDocData] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!item?.document_id) return;
    let active = true;

    async function loadSections() {
      setLoading(true);
      setError("");
      try {
        const res = await getDocumentChunks(item.document_id);
        if (active) {
          setDocData(res);
        }
      } catch (err) {
        if (active) {
          setError(err.message || "Could not load surrounding sections.");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadSections();
    return () => {
      active = false;
    };
  }, [item?.document_id]);

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  if (!item) return null;

  const sections = docData?.chunks || [];
  const currentIdx = sections.findIndex((c) => c.chunk_id === item.chunk_id);
  const prevSection = currentIdx > 0 ? sections[currentIdx - 1] : null;
  const activeSection = currentIdx >= 0 ? sections[currentIdx] : null;
  const nextSection =
    currentIdx >= 0 && currentIdx < sections.length - 1
      ? sections[currentIdx + 1]
      : null;

  async function handleCopy() {
    const textToCopy = activeSection?.text || item.text || "";
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      toast.success("Section copied to clipboard.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy text.");
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="section-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"
        onClick={onClose}
      />

      <div className="relative z-10 flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <h3
              id="section-modal-title"
              className="truncate text-lg font-bold text-slate-900 dark:text-white"
            >
              {item.file_name}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Page {item.page} · Section {item.chunk_number + 1}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {copied ? "Copied!" : "Copy text"}
            </button>

            {onFeedback && (
              <>
                <button
                  type="button"
                  onClick={() => onFeedback(item.chunk_id, "up")}
                  aria-label="Helpful"
                  className={`rounded-xl border px-3 py-2 text-sm transition ${
                    currentFeedback === "up"
                      ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                      : "border-slate-300 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  }`}
                >
                  👍
                </button>
                <button
                  type="button"
                  onClick={() => onFeedback(item.chunk_id, "down")}
                  aria-label="Not helpful"
                  className={`rounded-xl border px-3 py-2 text-sm transition ${
                    currentFeedback === "down"
                      ? "border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300"
                      : "border-slate-300 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  }`}
                >
                  👎
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close window"
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {query && (
            <div className="text-sm text-slate-500 dark:text-slate-400">
              Your question:{" "}
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                "{query}"
              </span>
            </div>
          )}

          {loading ? (
            <div className="space-y-3 animate-pulse">
              <div className="h-20 rounded-xl bg-slate-100 dark:bg-slate-800" />
              <div className="h-32 rounded-xl bg-indigo-50 dark:bg-indigo-950/40" />
            </div>
          ) : error ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
              {error}
            </div>
          ) : (
            <>
              {prevSection && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Before this · Page {prevSection.page} · Section {prevSection.chunk_number + 1}
                  </div>
                  <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {prevSection.text}
                  </p>
                </div>
              )}

              <div className="rounded-xl border-2 border-indigo-500/70 bg-indigo-50/40 p-5 dark:border-indigo-500/50 dark:bg-indigo-950/30">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
                  Matching Section · Page {(activeSection || item).page} · Section{" "}
                  {(activeSection || item).chunk_number + 1}
                </div>
                <p className="whitespace-pre-line text-base leading-relaxed text-slate-900 dark:text-slate-100">
                  {(activeSection || item).text}
                </p>
              </div>

              {nextSection && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    After this · Page {nextSection.page} · Section {nextSection.chunk_number + 1}
                  </div>
                  <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {nextSection.text}
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
