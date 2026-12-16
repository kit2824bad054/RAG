import React, { useState } from "react";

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
        className="rounded bg-amber-200/90 px-0.5 font-medium text-slate-900 dark:bg-amber-400/30 dark:text-amber-200"
      >
        {part}
      </mark>
    );
  });
}

function computeRrfContribution(denseRank, bm25Rank, appliedSettings) {
  const k = appliedSettings?.rrf_k ?? 60;
  const wDense = appliedSettings?.dense_weight ?? 1.0;
  const wBm25 = appliedSettings?.bm25_weight ?? 1.0;

  const denseTerm = denseRank ? wDense / (k + denseRank) : 0;
  const bm25Term = bm25Rank ? wBm25 / (k + bm25Rank) : 0;
  return {
    k,
    wDense,
    wBm25,
    denseTerm,
    bm25Term,
    total: denseTerm + bm25Term,
  };
}

export default function ResultCard({
  item,
  query,
  compact = false,
  showExplain = false,
  appliedSettings = null,
  onViewFullChunk = null,
  onFeedback = null,
  currentFeedback = null,
}) {
  const [explainOpen, setExplainOpen] = useState(false);

  const displayRank = item.new_rank ?? item.rrf_rank ?? item.rank;
  const displayScore =
    item.rerank_score ?? item.rrf_score ?? item.score ?? 0;
  const rankChange = item.rank_change;
  const denseRank = item.dense_rank;
  const bm25Rank = item.bm25_rank;

  const rrfBreakdown = computeRrfContribution(
    denseRank,
    bm25Rank,
    appliedSettings
  );

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-indigo-300 hover:shadow dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-6 min-w-[1.5rem] items-center justify-center rounded-md bg-indigo-50 px-2 text-xs font-bold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
            #{displayRank}
          </span>
          <span className="break-all text-sm font-semibold text-slate-900 dark:text-slate-100">
            {item.file_name}
          </span>
          <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            Page {item.page} · Chunk {item.chunk_number}
          </span>
        </div>

        {/* Rank & Score Badges */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {denseRank !== undefined && (
            <span
              className={`rounded-full px-2 py-0.5 font-medium ${
                denseRank
                  ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                  : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
              }`}
            >
              {denseRank ? `Dense #${denseRank}` : "Dense —"}
            </span>
          )}

          {bm25Rank !== undefined && (
            <span
              className={`rounded-full px-2 py-0.5 font-medium ${
                bm25Rank
                  ? "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300"
                  : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
              }`}
            >
              {bm25Rank ? `BM25 #${bm25Rank}` : "BM25 —"}
            </span>
          )}

          {typeof rankChange === "number" && (
            <span
              className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-medium ${
                rankChange > 0
                  ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                  : rankChange < 0
                  ? "bg-rose-50 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300"
                  : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              }`}
              title={`Old RRF rank #${item.old_rank ?? item.rank_before} -> New rank #${displayRank}`}
            >
              {rankChange > 0
                ? `↑ Re-ranked +${rankChange}`
                : rankChange < 0
                ? `↓ Re-ranked ${rankChange}`
                : "• Rank unchanged"}
            </span>
          )}

          <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono font-semibold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
            Score {Number(displayScore).toFixed(4)}
          </span>
        </div>
      </div>

      {/* Snippet with Highlighted Matched Keywords */}
      <p
        className={`mt-3 whitespace-pre-line leading-relaxed text-slate-700 dark:text-slate-300 ${
          compact ? "text-xs line-clamp-6" : "text-sm line-clamp-5"
        }`}
      >
        {highlightText(item.text, query, item.matched_terms)}
      </p>

      {/* Action Footer (View Full Chunk, Explain, Feedback) */}
      {!compact && (showExplain || onViewFullChunk || onFeedback) && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            {onViewFullChunk && (
              <button
                type="button"
                onClick={() => onViewFullChunk(item)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                View full chunk
              </button>
            )}

            {showExplain && (
              <button
                type="button"
                onClick={() => setExplainOpen((prev) => !prev)}
                className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-900/60 dark:bg-indigo-950/50 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
              >
                {explainOpen ? "Hide explanation ▲" : "Explain this result ▼"}
              </button>
            )}
          </div>

          {onFeedback && (
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-slate-400">Helpful?</span>
              <button
                type="button"
                onClick={() => onFeedback(item.chunk_id, "up")}
                className={`rounded-md border px-2 py-0.5 text-xs transition ${
                  currentFeedback === "up"
                    ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                    : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
                title="Thumbs up"
              >
                👍
              </button>
              <button
                type="button"
                onClick={() => onFeedback(item.chunk_id, "down")}
                className={`rounded-md border px-2 py-0.5 text-xs transition ${
                  currentFeedback === "down"
                    ? "border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300"
                    : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
                title="Thumbs down"
              >
                👎
              </button>
            </div>
          )}
        </div>
      )}

      {/* Expandable "Explain this result" Panel */}
      {explainOpen && (
        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <div className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                Retriever Ranks
              </div>
              <div className="mt-1 space-y-0.5 text-slate-800 dark:text-slate-200">
                <div>
                  Dense: <strong>{denseRank ? `#${denseRank}` : "Not in top prefetch"}</strong>
                </div>
                <div>
                  BM25: <strong>{bm25Rank ? `#${bm25Rank}` : "Not in top prefetch"}</strong>
                </div>
              </div>
            </div>

            <div>
              <div className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                RRF Contribution (k={rrfBreakdown.k})
              </div>
              <div className="mt-1 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                {denseRank ? `${rrfBreakdown.wDense}/(${rrfBreakdown.k}+${denseRank})` : "0"} +{" "}
                {bm25Rank ? `${rrfBreakdown.wBm25}/(${rrfBreakdown.k}+${bm25Rank})` : "0"}
              </div>
              <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-white">
                Qdrant RRF: {typeof item.rrf_score === "number" ? item.rrf_score.toFixed(5) : rrfBreakdown.total.toFixed(5)}
              </div>
            </div>

            <div>
              <div className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                Cross-Encoder Stage
              </div>
              <div className="mt-1 text-slate-800 dark:text-slate-200">
                Score:{" "}
                <strong className="font-mono">
                  {typeof item.rerank_score === "number"
                    ? item.rerank_score.toFixed(4)
                    : "N/A (not re-ranked in this mode)"}
                </strong>
              </div>
              {typeof item.old_rank === "number" && (
                <div className="text-slate-600 dark:text-slate-400">
                  Rank: RRF #{item.old_rank} → Final #{displayRank}
                </div>
              )}
            </div>

            <div>
              <div className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                Matched Terms ({item.matched_terms?.length ?? 0})
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                {item.matched_terms && item.matched_terms.length > 0 ? (
                  item.matched_terms.map((term) => (
                    <span
                      key={term}
                      className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[11px] text-amber-900 dark:bg-amber-400/20 dark:text-amber-200"
                    >
                      {term}
                    </span>
                  ))
                ) : (
                  <span className="text-slate-500 dark:text-slate-400">
                    Semantic match (no exact tokens)
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </article>
  );
}
