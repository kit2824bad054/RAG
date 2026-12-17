import React, { useState } from "react";
import { Card } from "./ui/Card";

const DIAGRAM_STEPS = [
  {
    step: "1",
    title: "Your Files",
    detail: "PDF, TXT, or Markdown guides you upload.",
    badgeClass: "bg-slate-800 text-white dark:bg-slate-700",
  },
  {
    step: "2",
    title: "Split into Sections",
    detail: "Long pages are divided into short, readable parts with page numbers.",
    badgeClass: "bg-slate-700 text-white dark:bg-slate-600",
  },
  {
    step: "3",
    title: "Meaning + Exact Words",
    detail: "Two helpers scan together: one looks for ideas, one looks for exact words.",
    badgeClass: "bg-indigo-600 text-white",
  },
  {
    step: "4",
    title: "Combined Ranking",
    detail: "Both lists are blended so strong matches rise to the top.",
    badgeClass: "bg-amber-500 text-white",
  },
  {
    step: "5",
    title: "Best-Answer Check",
    detail: "A final careful check puts the clearest direct answers at #1.",
    badgeClass: "bg-violet-600 text-white",
  },
  {
    step: "6",
    title: "Top Results",
    detail: "You get highlighted sections with file name and page number.",
    badgeClass: "bg-emerald-600 text-white",
  },
];

const GLOSSARY_ITEMS = [
  {
    label: "Meaning match",
    colorClass:
      "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/70 dark:text-indigo-300 dark:border-indigo-800",
    plainExplanation:
      "Understands the overall idea of your question. Even if a document uses different words or synonyms, Meaning match still finds the right section.",
    whenItHelps:
      "Great for natural questions like 'Why is my server refusing connections?'",
  },
  {
    label: "Exact word match",
    colorClass:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800",
    plainExplanation:
      "Hunts for the exact words, names, error codes, or numbers you typed—giving extra weight to rare words that identify a specific topic.",
    whenItHelps:
      "Great for exact codes, IDs, and names like 'ERR_CONNECTION_REFUSED' or 'Qdrant'.",
  },
  {
    label: "Combined ranking",
    colorClass:
      "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800",
    plainExplanation:
      "Combines the Meaning match list and the Exact word match list fairly into one merged list, rewarding sections that appeared high in both.",
    whenItHelps:
      "Ensures you get the strengths of both search styles without missing anything.",
  },
  {
    label: "Best-answer check",
    colorClass:
      "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/70 dark:text-violet-300 dark:border-violet-800",
    plainExplanation:
      "Takes the top merged candidates and reads each section word-by-word alongside your question to move the most direct answer to the top.",
    whenItHelps:
      "Makes sure the #1 result genuinely answers your specific question.",
  },
];

const FAQS = [
  {
    q: "What file types can I upload?",
    a: "You can upload PDF (.pdf), plain text (.txt), and Markdown (.md) files on the My Documents tab.",
  },
  {
    q: "What happens if I upload the same file twice?",
    a: "DocFinder detects that the file is already there and cleanly updates its sections instead of creating duplicate results.",
  },
  {
    q: "What do Relevance: High, Medium, and Low mean?",
    a: "High means the section strongly answers your question. Medium means it is related or partially answers it. Low means it only touches on part of what you asked.",
  },
  {
    q: "How is this better than Ctrl+F in a PDF reader?",
    a: "Ctrl+F only finds exact letters you type, one file at a time. DocFinder searches across all your uploaded files at once, understands paraphrased questions, and also catches exact codes.",
  },
  {
    q: "Can I see how a search result was chosen?",
    a: "Yes! Click 'Why this result?' on any result card for a one-sentence reason, or turn ON 'Show behind the scenes' on the Search tab to see all 4 steps and their speeds.",
  },
];

const TECH_STACK = [
  {
    layer: "Frontend UI",
    details: "React 18, Vite, Tailwind CSS (light/dark themes, responsive layout, custom SVG charts)",
  },
  {
    layer: "Backend API",
    details: "FastAPI, Pydantic v2 validation, Uvicorn, SQLite (search history & feedback storage)",
  },
  {
    layer: "Vector Database",
    details: "Qdrant using the Query API (query_points) with named dense (Cosine) and sparse BM25 (IDF modifier) vectors",
  },
  {
    layer: "Dense Model",
    details: "BAAI/bge-small-en-v1.5 via FastEmbed (CPU-friendly 384-dim semantic embeddings)",
  },
  {
    layer: "Sparse Lexical Model",
    details: "Qdrant/bm25 via FastEmbed with Qdrant Modifier.IDF",
  },
  {
    layer: "Cross-Encoder Re-ranker",
    details: "Xenova/ms-marco-MiniLM-L-6-v2 via FastEmbed TextCrossEncoder (re-ranks top 30 RRF candidates -> top 5)",
  },
  {
    layer: "Chunking & Evaluation",
    details: "~300 tokens per chunk with 50-token overlap, deterministic UUIDv5 chunk IDs; evaluated on BEIR SciFact (Recall@10, MRR@10, NDCG@10)",
  },
];

export default function AboutPage({ onStartTour }) {
  const [openFaq, setOpenFaq] = useState(0);

  return (
    <div className="space-y-10 py-2">
      {/* Header */}
      <Card className="p-7 sm:p-9">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl dark:text-white">
              Help &amp; How DocFinder Works
            </h1>
            <p className="text-base leading-relaxed text-slate-600 dark:text-slate-300">
              Everything you need to know in plain English—plus the full technical stack
              summary at the bottom for your project report.
            </p>
          </div>

          {onStartTour && (
            <button
              type="button"
              onClick={onStartTour}
              className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-900/60 dark:bg-indigo-950/60 dark:text-indigo-300"
            >
              Take the quick 4-step tour
            </button>
          )}
        </div>
      </Card>

      {/* 1. Plain-Words Diagram */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            How the system works (plain-words diagram)
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Follow a question from left to right to see how answers are found inside your files.
          </p>
        </div>

        <Card className="p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
            {DIAGRAM_STEPS.map((item, idx) => (
              <div key={item.step} className="relative flex flex-col">
                <div className="flex-1 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                  <span
                    className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${item.badgeClass}`}
                  >
                    {item.step}
                  </span>
                  <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {item.detail}
                  </p>
                </div>

                {idx < DIAGRAM_STEPS.length - 1 && (
                  <div
                    aria-hidden="true"
                    className="hidden lg:flex absolute -right-3 top-1/2 z-10 h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-white text-xs font-bold text-slate-400 shadow ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700"
                  >
                    →
                  </div>
                )}
              </div>
            ))}
          </div>
        </Card>
      </section>

      {/* 2. Glossary of the 4 Labels */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Glossary: What the 4 labels mean
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Simple definitions of the four search helpers used across the app (plus &ldquo;Section&rdquo;, which simply means a short paragraph from a document).
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {GLOSSARY_ITEMS.map((item) => (
            <Card key={item.label} className="p-6 space-y-3">
              <span
                className={`inline-block rounded-full border px-3.5 py-1 text-sm font-bold ${item.colorClass}`}
              >
                {item.label}
              </span>
              <p className="text-base leading-relaxed text-slate-700 dark:text-slate-200">
                {item.plainExplanation}
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                <strong>When it helps:</strong> {item.whenItHelps}
              </p>
            </Card>
          ))}
        </div>
      </section>

      {/* 3. FAQs */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">
          Frequently Asked Questions
        </h2>

        <div className="space-y-3">
          {FAQS.map((faq, idx) => {
            const isOpen = openFaq === idx;
            return (
              <Card key={faq.q} className="overflow-hidden">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                  className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left font-semibold text-slate-900 hover:bg-slate-50 dark:text-white dark:hover:bg-slate-800/50"
                >
                  <span className="text-base">{faq.q}</span>
                  <span className="text-lg text-slate-400">
                    {isOpen ? "−" : "+"}
                  </span>
                </button>
                {isOpen && (
                  <div className="border-t border-slate-100 px-6 py-4 text-base leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-300">
                    {faq.a}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      </section>

      {/* 4. Tech Stack for Project Report (Technical terms allowed here) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Tech Stack &amp; Architecture (For Project Report)
          </h2>
          <span className="rounded-full bg-slate-200 px-3 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            Technical Reference
          </span>
        </div>

        <Card className="overflow-hidden">
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {TECH_STACK.map((row) => (
              <div
                key={row.layer}
                className="flex flex-col gap-1 px-6 py-4 sm:flex-row sm:items-center sm:gap-6"
              >
                <div className="sm:w-52 shrink-0 text-sm font-bold text-indigo-700 dark:text-indigo-300">
                  {row.layer}
                </div>
                <div className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {row.details}
                </div>
              </div>
            ))}
          </div>
        </Card>
      </section>
    </div>
  );
}
