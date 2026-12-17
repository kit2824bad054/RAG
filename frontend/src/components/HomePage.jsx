import React, { useState } from "react";
import { Card } from "./ui/Card";
import HelpTooltip from "./ui/HelpTooltip";

const THREE_STEPS = [
  {
    number: "1",
    title: "Upload your files",
    description:
      "Drop in your PDFs, notes, or text files. We safely organize them into readable sections.",
  },
  {
    number: "2",
    title: "Ask a question in your own words",
    description:
      "Type naturally like you would ask a person, or search for an exact name, code, or number.",
  },
  {
    number: "3",
    title: "Get the best matching sections with the source",
    description:
      "See the most helpful sections highlighted right away, complete with file name and page number.",
  },
];

export default function HomePage({ onTrySample, onNavigate }) {
  const [loadingSample, setLoadingSample] = useState(false);

  async function handleSampleClick(question, mode = "rerank") {
    setLoadingSample(true);
    try {
      await onTrySample(question, mode);
    } finally {
      setLoadingSample(false);
    }
  }

  return (
    <div className="space-y-12 py-2">
      {/* Hero Section */}
      <Card className="p-8 sm:p-12">
        <div className="max-w-3xl space-y-6">
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl dark:text-white leading-tight">
            Find answers inside your documents in seconds
          </h1>
          <p className="text-lg leading-relaxed text-slate-600 sm:text-xl dark:text-slate-300">
            Upload your files and ask questions in plain English—get the exact matching section,
            file name, and page number without reading every page.
          </p>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <button
              type="button"
              disabled={loadingSample}
              onClick={() =>
                handleSampleClick(
                  "How does combined ranking find better answers?",
                  "rerank"
                )
              }
              className="inline-flex items-center gap-2.5 rounded-2xl bg-indigo-600 px-7 py-4 text-base font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {loadingSample ? "Loading sample files..." : "Try a sample"}
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
              </svg>
            </button>

            <button
              type="button"
              onClick={() => onNavigate("documents")}
              className="inline-flex items-center gap-2 rounded-2xl border border-slate-300 bg-white px-6 py-4 text-base font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              Upload my files
            </button>
          </div>
        </div>
      </Card>

      {/* 3-Step Visual Guide */}
      <section className="space-y-6">
        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
            How it works in 3 simple steps
          </h2>
          <p className="text-base text-slate-600 dark:text-slate-400">
            No complicated setup—just upload, ask, and read your answer.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {THREE_STEPS.map((step) => (
            <Card key={step.number} className="p-7 flex flex-col justify-between space-y-4">
              <div className="space-y-4">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-xl font-extrabold text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-300">
                  {step.number}
                </div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                  {step.title}
                </h3>
                <p className="text-base leading-relaxed text-slate-600 dark:text-slate-300">
                  {step.description}
                </p>
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* Why is this better than normal search? */}
      <section className="space-y-6">
        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
            Why is this better than normal search?
          </h2>
          <p className="text-base text-slate-600 dark:text-slate-400">
            Normal Ctrl+F only finds exact words you type. We combine <strong>Meaning match</strong> and{" "}
            <strong>Exact word match</strong> so you never miss the right section.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Example 1: Meaning match */}
          <Card className="p-7 flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <span className="inline-block rounded-full bg-indigo-50 px-3.5 py-1.5 text-sm font-semibold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                  Meaning match (different words, same idea)
                </span>
                <HelpTooltip
                  label="What is Meaning match?"
                  text="Matches sections that express the same idea or concept as your question, even when completely different words are written."
                />
              </div>
              <div className="rounded-xl bg-slate-100 p-4 text-base font-medium text-slate-900 dark:bg-slate-800 dark:text-slate-100">
                "sentences expressing identical concepts using different vocabulary"
              </div>
              <p className="text-base leading-relaxed text-slate-600 dark:text-slate-300">
                Even if your document talks about <em>"similar meanings without sharing the exact same keywords"</em>,
                <strong> Meaning match</strong> understands the idea and still finds the right section.
              </p>
            </div>
            <div className="pt-2">
              <button
                type="button"
                disabled={loadingSample}
                onClick={() =>
                  handleSampleClick(
                    "sentences expressing identical concepts using different vocabulary",
                    "dense"
                  )
                }
                className="text-base font-semibold text-indigo-600 hover:text-indigo-700 disabled:opacity-60 dark:text-indigo-400 dark:hover:text-indigo-300"
              >
                Try Meaning match example →
              </button>
            </div>
          </Card>

          {/* Example 2: Exact word match */}
          <Card className="p-7 flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <span className="inline-block rounded-full bg-sky-50 px-3.5 py-1.5 text-sm font-semibold text-sky-700 dark:bg-sky-950/70 dark:text-sky-300">
                  Exact word match (names, codes, numbers)
                </span>
                <HelpTooltip
                  label="What is Exact word match?"
                  text="Matches exact spellings, rare terms, names, error codes, and numbers—great when precision matters."
                />
              </div>
              <div className="rounded-xl bg-slate-100 p-4 font-mono text-base font-medium text-slate-900 dark:bg-slate-800 dark:text-slate-100">
                "ERR_CONNECTION_REFUSED"
              </div>
              <p className="text-base leading-relaxed text-slate-600 dark:text-slate-300">
                When you look up an error code, invoice ID, product number, or specific name,
                <strong> Exact word match</strong> jumps straight to the exact section containing it.
              </p>
            </div>
            <div className="pt-2">
              <button
                type="button"
                disabled={loadingSample}
                onClick={() => handleSampleClick("ERR_CONNECTION_REFUSED", "bm25")}
                className="text-base font-semibold text-sky-600 hover:text-sky-700 disabled:opacity-60 dark:text-sky-400 dark:hover:text-sky-300"
              >
                Try Exact word match example →
              </button>
            </div>
          </Card>
        </div>
      </section>
    </div>
  );
}
