import React from "react";

const TABS = [
  { id: "search", label: "Search" },
  { id: "compare", label: "Compare" },
  { id: "documents", label: "Documents" },
  { id: "evaluation", label: "Evaluation" },
];

export default function Header({ activeTab, onTabChange, health, healthError }) {
  const isOk = health?.status === "ok";

  return (
    <header className="border-b border-slate-200 bg-white sticky top-0 z-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white font-bold text-sm shadow-sm">
                HR
              </div>
              <div>
                <h1 className="text-lg font-semibold text-slate-900 leading-tight">
                  Hybrid Retrieval Studio
                </h1>
                <p className="text-xs text-slate-500">
                  BGE-small + BM25 + Qdrant RRF + MiniLM Cross-Encoder
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {healthError ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-200">
                <span className="h-2 w-2 rounded-full bg-rose-500" />
                Backend Offline
              </span>
            ) : !health ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                <span className="h-2 w-2 rounded-full bg-slate-400 animate-pulse" />
                Checking API...
              </span>
            ) : (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset ${
                  isOk
                    ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                    : "bg-amber-50 text-amber-700 ring-amber-200"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    isOk ? "bg-emerald-500" : "bg-amber-500"
                  }`}
                />
                {isOk
                  ? `API & Qdrant Ready (${health.collection?.points_count ?? 0} chunks)`
                  : "Degraded (check Qdrant)"}
              </span>
            )}
          </div>
        </div>

        <nav className="flex gap-1 overflow-x-auto pb-2" aria-label="Primary">
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
