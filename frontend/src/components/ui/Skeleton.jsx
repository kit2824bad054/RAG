import React from "react";

export function SkeletonCard({ lines = 3 }) {
  return (
    <div className="animate-pulse rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between">
        <div className="h-4 w-1/3 rounded bg-slate-200 dark:bg-slate-800" />
        <div className="h-4 w-20 rounded bg-slate-200 dark:bg-slate-800" />
      </div>
      <div className="mt-4 space-y-2">
        {Array.from({ length: lines }).map((_, idx) => (
          <div
            key={idx}
            className={`h-3 rounded bg-slate-100 dark:bg-slate-800/70 ${
              idx === lines - 1 ? "w-4/6" : "w-full"
            }`}
          />
        ))}
      </div>
    </div>
  );
}

export function SkeletonTable({ rows = 4 }) {
  return (
    <div className="animate-pulse divide-y divide-slate-100 dark:divide-slate-800">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="flex items-center justify-between px-5 py-4">
          <div className="h-3.5 w-1/3 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-3.5 w-1/4 rounded bg-slate-100 dark:bg-slate-800/70" />
          <div className="h-6 w-16 rounded bg-slate-200 dark:bg-slate-800" />
        </div>
      ))}
    </div>
  );
}
