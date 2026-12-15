import React from "react";

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "for",
  "from",
  "how",
  "in",
  "is",
  "it",
  "of",
  "on",
  "or",
  "that",
  "the",
  "this",
  "to",
  "was",
  "what",
  "when",
  "where",
  "which",
  "who",
  "why",
  "with",
]);

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function highlightText(text, query) {
  if (!query || !text) return text;

  const rawTokens = query
    .trim()
    .split(/[\s,.;:!?()"'`]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t.toLowerCase()));

  const uniqueTokens = Array.from(new Set(rawTokens));
  if (uniqueTokens.length === 0) return text;

  // Sort longest first so multi-part codes like ERR_CONNECTION_REFUSED match whole
  uniqueTokens.sort((a, b) => b.length - a.length);
  const pattern = new RegExp(`(${uniqueTokens.map(escapeRegex).join("|")})`, "gi");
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
        className="rounded bg-amber-200/80 px-0.5 font-medium text-slate-900"
      >
        {part}
      </mark>
    );
  });
}

export default function ResultCard({ item, query, compact = false }) {
  const rankChange = item.rank_change;

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-indigo-200 hover:shadow">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-6 min-w-[1.5rem] items-center justify-center rounded-md bg-indigo-50 px-2 text-xs font-bold text-indigo-700">
            #{item.rank}
          </span>
          <span className="text-sm font-semibold text-slate-900 break-all">
            {item.file_name}
          </span>
          <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
            Page {item.page} · Chunk {item.chunk_number}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {typeof rankChange === "number" && rankChange !== 0 && (
            <span
              className={`rounded-full px-2 py-0.5 font-medium ${
                rankChange > 0
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-rose-50 text-rose-700"
              }`}
              title={`Was RRF rank #${item.rank_before}`}
            >
              {rankChange > 0 ? `+${rankChange}` : rankChange} from RRF #{item.rank_before}
            </span>
          )}
          {typeof item.rrf_score === "number" && item.rerank_score !== null && (
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-slate-600">
              RRF {item.rrf_score.toFixed(4)}
            </span>
          )}
          <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono font-semibold text-indigo-700">
            Score {Number(item.score).toFixed(4)}
          </span>
        </div>
      </div>

      <p
        className={`mt-3 whitespace-pre-line text-slate-700 leading-relaxed ${
          compact ? "text-xs line-clamp-6" : "text-sm"
        }`}
      >
        {highlightText(item.text, query)}
      </p>
    </article>
  );
}
