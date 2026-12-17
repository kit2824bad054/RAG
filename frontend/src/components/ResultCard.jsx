import React, { useState } from "react";
import HelpTooltip from "./ui/HelpTooltip";
import { useToast } from "./ui/ToastProvider";

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "for", "from",
  "how", "in", "is", "it", "of", "on", "or", "that", "the", "this",
  "to", "was", "what", "when", "where", "which", "who", "why", "with",
]);

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function highlightText(text, query, matchedTerms) {
  if (!text) return text;

  const tokens =
    Array.isArray(matchedTerms) && matchedTerms.length > 0
      ? matchedTerms
      : (query || "")
          .trim()
          .split(/[\s,.;:!?()"'`]+/)
          .map((t) => t.trim())
          .filter((t) => t.length >= 2 && !STOP_WORDS.has(t.toLowerCase()));

  const uniqueTokens = Array.from(new Set(tokens)).sort(
    (a, b) => b.length - a.length
  );
  if (uniqueTokens.length === 0) return text;

  const pattern = new RegExp(
    `(${uniqueTokens.map(escapeRegex).join("|")})`,
    "gi"
  );
  const parts = text.split(pattern);

  return parts.map((part, idx) => {
    const isMatch = uniqueTokens.some(
      (token) => token.toLowerCase() === part.toLowerCase()
    );
    if (!isMatch) {
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    }
    return (
      <mark
        key={idx}
        className="rounded bg-amber-200/90 px-1 font-medium text-slate-900 dark:bg-amber-400/30 dark:text-amber-100"
      >
        {part}
      </mark>
    );
  });
}

export function getRelevanceLabel(item, mode) {
  const score = Number(item.rerank_score ?? item.rrf_score ?? item.score ?? 0);

  if (mode === "rerank") {
    if (score >= 1.5) return "High";
    if (score >= -2.0) return "Medium";
    return "Low";
  }
  if (mode === "hybrid") {
    if (score >= 0.025) return "High";
    if (score >= 0.015) return "Medium";
    return "Low";
  }
  if (mode === "dense") {
    if (score >= 0.62) return "High";
    if (score >= 0.45) return "Medium";
    return "Low";
  }
  if (score >= 3.0) return "High";
  if (score >= 1.5) return "Medium";
  return "Low";
}

function buildPlainExplanation(item, position, mode) {
  const terms = (item.matched_terms || []).slice(0, 4);
  const quotedTerms = terms.map((t) => `'${t}'`).join(", ");
  const hasMeaning = Boolean(item.dense_rank) || mode === "dense";
  const hasExact = Boolean(item.bm25_rank) || terms.length > 0 || mode === "bm25";

  let reason = "";
  if (hasMeaning && hasExact && quotedTerms) {
    reason = `This section matched your question by meaning and also contains the ${
      terms.length === 1 ? "word" : "words"
    } ${quotedTerms}.`;
  } else if (hasExact && quotedTerms) {
    reason = `This section contains the exact ${
      terms.length === 1 ? "word" : "words"
    } ${quotedTerms} from your question.`;
  } else if (hasMeaning) {
    reason =
      "This section matched your question by meaning, even though it uses different words.";
  } else {
    reason = "This section closely relates to the topic of your question.";
  }

  return `${reason} It was ranked #${position} after a final check.`;
}

const RELEVANCE_STYLES = {
  High: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800/70",
  Medium:
    "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800/70",
  Low: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
};

export default function ResultCard({
  item,
  position,
  query,
  mode = "rerank",
  onShowFullSection,
  onFeedback,
  currentFeedback,
}) {
  const toast = useToast();
  const [whyOpen, setWhyOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const relevance = getRelevanceLabel(item, mode);
  const explanation = buildPlainExplanation(item, position, mode);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(item.text || "");
      setCopied(true);
      toast.success("Section copied to clipboard.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy text.");
    }
  }

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-indigo-300 hover:shadow dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700">
      {/* Header: File name, Page number, Relevance badge */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="break-all text-base font-bold text-slate-900 dark:text-white">
            {item.file_name}
          </span>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-sm font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            Page {item.page}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <span
            className={`rounded-full border px-3.5 py-1 text-sm font-semibold ${RELEVANCE_STYLES[relevance]}`}
          >
            Relevance: {relevance}
          </span>
          <HelpTooltip
            align="right"
            label="What does Relevance mean?"
            text="High means this section directly answers your question. Medium means it is closely related. Low means it only touches on part of your topic."
          />
        </div>
      </div>

      {/* Best-matching Section Text with Highlighted Words */}
      <p className="mt-4 whitespace-pre-line text-base leading-relaxed text-slate-700 dark:text-slate-200">
        {highlightText(item.text, query, item.matched_terms)}
      </p>

      {/* Why this result? expandable sentence */}
      <div className="mt-4">
        <button
          type="button"
          onClick={() => setWhyOpen((prev) => !prev)}
          className="text-sm font-medium text-indigo-600 underline-offset-4 hover:underline dark:text-indigo-400"
        >
          {whyOpen ? "Hide why this result" : "Why this result?"}
        </button>

        {whyOpen && (
          <p className="mt-2.5 rounded-xl border border-indigo-100 bg-indigo-50/60 px-4 py-3 text-sm leading-relaxed text-slate-700 dark:border-indigo-900/50 dark:bg-indigo-950/40 dark:text-slate-200">
            {explanation}
          </p>
        )}
      </div>

      {/* Action Buttons: Show full section, Copy, Thumbs up/down */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onShowFullSection && onShowFullSection(item)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Show full section
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copied ? "Copied!" : "Copy"}
          </button>
        </div>

        {onFeedback && (
          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-500 dark:text-slate-400">
              Helpful?
            </span>
            <button
              type="button"
              onClick={() => onFeedback(item.chunk_id, "up")}
              aria-label="Thumbs up"
              className={`rounded-xl border px-3 py-1.5 text-base transition ${
                currentFeedback === "up"
                  ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              👍
            </button>
            <button
              type="button"
              onClick={() => onFeedback(item.chunk_id, "down")}
              aria-label="Thumbs down"
              className={`rounded-xl border px-3 py-1.5 text-base transition ${
                currentFeedback === "down"
                  ? "border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              👎
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
