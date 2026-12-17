import React, { useEffect, useState } from "react";

export const TOUR_STORAGE_KEY = "docfinder_tour_seen_v1";

const TOUR_STEPS = [
  {
    id: "home",
    tab: "home",
    title: "Welcome to DocFinder!",
    description:
      "Use the tabs at the top to move between Home, Search, My Documents, Evaluation, and Help / About. Click 'Try a sample' anytime for an instant demo.",
  },
  {
    id: "documents",
    tab: "documents",
    title: "Step 1: Add your files in My Documents",
    description:
      "Drag and drop PDF, TXT, or Markdown files here—or click 'Load sample files' to try built-in guides right away.",
  },
  {
    id: "search",
    tab: "search",
    title: "Step 2: Ask questions on Search",
    description:
      "Type a question in everyday English or an exact code. Curious how answers are chosen? Turn on 'Show behind the scenes' to watch all 4 steps.",
  },
  {
    id: "help",
    tab: "about",
    title: "Step 3: Evaluation & Help / About",
    description:
      "Visit Evaluation for plain-English accuracy charts, or open Help / About anytime for the glossary, FAQs, and project report tech stack.",
  },
];

export default function GuidedTour({ open, onClose, onNavigateTab }) {
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setStepIndex(0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(e) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const step = TOUR_STEPS[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  function goToStep(nextIdx) {
    const clamped = Math.max(0, Math.min(TOUR_STEPS.length - 1, nextIdx));
    setStepIndex(clamped);
    if (typeof onNavigateTab === "function") {
      onNavigateTab(TOUR_STEPS[clamped].tab);
    }
  }

  return (
    <div
      className="fixed bottom-5 right-5 left-5 z-50 mx-auto max-w-md sm:left-auto"
      role="dialog"
      aria-modal="false"
      aria-labelledby="guided-tour-title"
    >
      <div className="rounded-2xl border-2 border-indigo-500 bg-white p-5 shadow-2xl dark:border-indigo-400 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
            Quick Tour · {stepIndex + 1} of {TOUR_STEPS.length}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          >
            Skip tour
          </button>
        </div>

        <h3
          id="guided-tour-title"
          className="mt-3 text-lg font-bold text-slate-900 dark:text-white"
        >
          {step.title}
        </h3>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {step.description}
        </p>

        {/* Step dots */}
        <div className="mt-4 flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {TOUR_STEPS.map((s, idx) => (
              <span
                key={s.id}
                className={`h-2 rounded-full transition-all ${
                  idx === stepIndex
                    ? "w-5 bg-indigo-600 dark:bg-indigo-400"
                    : "w-2 bg-slate-300 dark:bg-slate-700"
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                onClick={() => goToStep(stepIndex - 1)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Back
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (isLast) {
                  onClose();
                } else {
                  goToStep(stepIndex + 1);
                }
              }}
              className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              {isLast ? "Done" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
