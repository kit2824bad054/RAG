import React from "react";
import { Card } from "./ui/Card";

const STEP_STYLES = {
  1: {
    stepBadge:
      "bg-indigo-600 text-white dark:bg-indigo-500",
    border:
      "border-indigo-200 dark:border-indigo-900/70",
    headerBg:
      "bg-indigo-50/80 dark:bg-indigo-950/40",
    timePill:
      "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/70 dark:text-indigo-200",
    rankText:
      "text-indigo-700 dark:text-indigo-300",
  },
  2: {
    stepBadge:
      "bg-emerald-600 text-white dark:bg-emerald-500",
    border:
      "border-emerald-200 dark:border-emerald-900/70",
    headerBg:
      "bg-emerald-50/80 dark:bg-emerald-950/40",
    timePill:
      "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/70 dark:text-emerald-200",
    rankText:
      "text-emerald-700 dark:text-emerald-300",
  },
  3: {
    stepBadge:
      "bg-amber-500 text-white dark:bg-amber-500",
    border:
      "border-amber-200 dark:border-amber-900/70",
    headerBg:
      "bg-amber-50/80 dark:bg-amber-950/40",
    timePill:
      "bg-amber-100 text-amber-800 dark:bg-amber-900/70 dark:text-amber-200",
    rankText:
      "text-amber-700 dark:text-amber-300",
  },
  4: {
    stepBadge:
      "bg-violet-600 text-white dark:bg-violet-500",
    border:
      "border-violet-200 dark:border-violet-900/70",
    headerBg:
      "bg-violet-50/80 dark:bg-violet-950/40",
    timePill:
      "bg-violet-100 text-violet-800 dark:bg-violet-900/70 dark:text-violet-200",
    rankText:
      "text-violet-700 dark:text-violet-300",
  },
};

function formatMs(ms) {
  return `${Number(ms || 0).toFixed(1)} ms`;
}

function StepCard({ stepNumber, title, explanation, timeMs, children }) {
  const theme = STEP_STYLES[stepNumber];

  return (
    <div
      className={`overflow-hidden rounded-2xl border bg-white shadow-sm dark:bg-slate-900 ${theme.border}`}
    >
      <div className={`border-b px-5 py-4 ${theme.border} ${theme.headerBg}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${theme.stepBadge}`}
            >
              {stepNumber}
            </span>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {title}
            </h3>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${theme.timePill}`}
          >
            {formatMs(timeMs)}
          </span>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {explanation}
        </p>
      </div>

      <div className="p-4 space-y-2.5">{children}</div>
    </div>
  );
}

function StepItemRow({
  rank,
  item,
  rankColorClass,
  badges = null,
  onSelectSection,
}) {
  return (
    <button
      type="button"
      onClick={() => onSelectSection && onSelectSection(item)}
      className="w-full rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 text-left transition hover:border-slate-300 hover:bg-slate-100/80 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-slate-700 dark:hover:bg-slate-800/70"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className={`text-sm font-bold tabular-nums ${rankColorClass}`}>
            #{rank}
          </span>
          <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
            {item.file_name}
          </span>
          <span className="shrink-0 rounded bg-white px-1.5 py-0.5 text-xs font-medium text-slate-500 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:ring-slate-700">
            Page {item.page}
          </span>
        </div>
        {badges}
      </div>
      <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        {item.text}
      </p>
    </button>
  );
}

function MovementBadge({ oldRank, rankChange }) {
  if (rankChange > 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300">
        <span aria-hidden="true">↑</span>
        Moved up {rankChange} (from #{oldRank})
      </span>
    );
  }
  if (rankChange < 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-800 dark:bg-rose-950/80 dark:text-rose-300">
        <span aria-hidden="true">↓</span>
        Moved down {Math.abs(rankChange)} (from #{oldRank})
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
      <span aria-hidden="true">→</span>
      Same spot (#{oldRank})
    </span>
  );
}

export default function BehindTheScenesPanel({ traceData, onSelectSection }) {
  if (!traceData) {
    return (
      <Card className="border-dashed p-6 text-center text-sm text-slate-600 dark:text-slate-300">
        Behind-the-scenes view is on. Run any search above to watch all 4 steps
        work together on your question.
      </Card>
    );
  }

  const latencies = traceData.stage_latencies_ms || {};
  const step1List = (traceData.dense_results || []).slice(0, 5);
  const step2List = (traceData.bm25_results || []).slice(0, 5);
  const step3List = (traceData.rrf_results || []).slice(0, 5);
  const step4List = (traceData.reranked_results || []).slice(0, 5);

  return (
    <Card className="space-y-5 border-slate-200 bg-slate-50/60 p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900/50">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Behind the scenes: 4 steps for &ldquo;{traceData.query}&rdquo;
          </h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
            Click any section below to read it in full. Total search time:{" "}
            <strong className="text-slate-900 dark:text-slate-200">
              {formatMs(latencies.total_ms)}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span className="rounded-full bg-indigo-100 px-2.5 py-1 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-200">
            1. Meaning match
          </span>
          <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200">
            2. Exact word match
          </span>
          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-800 dark:bg-amber-950/70 dark:text-amber-200">
            3. Combined ranking
          </span>
          <span className="rounded-full bg-violet-100 px-2.5 py-1 text-violet-800 dark:bg-violet-950/70 dark:text-violet-200">
            4. Best-answer check
          </span>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Step 1: Meaning match */}
        <StepCard
          stepNumber={1}
          title="Meaning match found these sections"
          explanation="Looked for sections that share the same overall idea as your question, even with different wording."
          timeMs={latencies.dense_ms}
        >
          {step1List.length === 0 ? (
            <p className="py-4 text-center text-sm text-slate-500 dark:text-slate-400">
              No meaning matches found for this question.
            </p>
          ) : (
            step1List.map((item, idx) => (
              <StepItemRow
                key={`step1-${item.chunk_id}-${idx}`}
                rank={item.rank || idx + 1}
                item={item}
                rankColorClass={STEP_STYLES[1].rankText}
                onSelectSection={onSelectSection}
              />
            ))
          )}
        </StepCard>

        {/* Step 2: Exact word match */}
        <StepCard
          stepNumber={2}
          title="Exact word match found these sections"
          explanation="Looked for sections containing the exact words, names, numbers, or codes from your question."
          timeMs={latencies.bm25_ms}
        >
          {step2List.length === 0 ? (
            <p className="py-4 text-center text-sm text-slate-500 dark:text-slate-400">
              No sections contained exact words from your question.
            </p>
          ) : (
            step2List.map((item, idx) => (
              <StepItemRow
                key={`step2-${item.chunk_id}-${idx}`}
                rank={item.rank || idx + 1}
                item={item}
                rankColorClass={STEP_STYLES[2].rankText}
                onSelectSection={onSelectSection}
                badges={
                  item.matched_terms?.length > 0 ? (
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200">
                      Words: {item.matched_terms.slice(0, 3).join(", ")}
                    </span>
                  ) : null
                }
              />
            ))
          )}
        </StepCard>

        {/* Step 3: Combined ranking */}
        <StepCard
          stepNumber={3}
          title="Combined ranking merged both lists"
          explanation="Merged Step 1 and Step 2 together so sections appearing near the top of both lists rose higher."
          timeMs={latencies.rrf_ms}
        >
          {step3List.length === 0 ? (
            <p className="py-4 text-center text-sm text-slate-500 dark:text-slate-400">
              No combined candidates to merge.
            </p>
          ) : (
            step3List.map((item, idx) => (
              <StepItemRow
                key={`step3-${item.chunk_id}-${idx}`}
                rank={item.rrf_rank || idx + 1}
                item={item}
                rankColorClass={STEP_STYLES[3].rankText}
                onSelectSection={onSelectSection}
                badges={
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.dense_rank && (
                      <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-200">
                        Meaning #{item.dense_rank}
                      </span>
                    )}
                    {item.bm25_rank && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200">
                        Exact #{item.bm25_rank}
                      </span>
                    )}
                  </div>
                }
              />
            ))
          )}
        </StepCard>

        {/* Step 4: Best-answer check */}
        <StepCard
          stepNumber={4}
          title="Best-answer check re-ordered the top results"
          explanation="Carefully compared each merged section against your full question and moved the clearest answers up."
          timeMs={latencies.rerank_ms}
        >
          {step4List.length === 0 ? (
            <p className="py-4 text-center text-sm text-slate-500 dark:text-slate-400">
              No final sections to re-order.
            </p>
          ) : (
            step4List.map((item, idx) => (
              <StepItemRow
                key={`step4-${item.chunk_id}-${idx}`}
                rank={item.new_rank || idx + 1}
                item={item}
                rankColorClass={STEP_STYLES[4].rankText}
                onSelectSection={onSelectSection}
                badges={
                  <MovementBadge
                    oldRank={item.old_rank}
                    rankChange={item.rank_change}
                  />
                }
              />
            ))
          )}
        </StepCard>
      </div>
    </Card>
  );
}
