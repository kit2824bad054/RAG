import React, { useEffect, useRef, useState } from "react";
import {
  deleteDocument,
  getDocumentChunks,
  loadSampleDocuments,
  uploadDocument,
} from "../api/client";
import { Card, CardHeader } from "./ui/Card";
import HelpTooltip from "./ui/HelpTooltip";
import { SkeletonTable } from "./ui/Skeleton";
import { useToast } from "./ui/ToastProvider";

const PROGRESS_STEPS = [
  { key: "reading", label: "Reading your file..." },
  { key: "splitting", label: "Splitting into sections..." },
  { key: "indexing", label: "Making it searchable..." },
];

function formatUploadDate(isoString) {
  if (!isoString) return "Added earlier";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "Added earlier";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function SectionsViewerModal({ doc, onClose }) {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sections, setSections] = useState([]);

  useEffect(() => {
    if (!doc?.document_id) return;
    let active = true;

    async function load() {
      setLoading(true);
      setError("");
      try {
        const res = await getDocumentChunks(doc.document_id);
        if (active) setSections(res.chunks || []);
      } catch (err) {
        if (active) setError(err.message || "Could not open sections.");
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [doc?.document_id]);

  useEffect(() => {
    function onKey(e) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!doc) return null;

  async function handleCopy(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Section text copied.");
    } catch {
      toast.error("Could not copy text.");
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sections-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"
        onClick={onClose}
      />

      <div className="relative z-10 flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <h3
              id="sections-modal-title"
              className="truncate text-lg font-bold text-slate-900 dark:text-white"
            >
              {doc.file_name}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {doc.page_count} {doc.page_count === 1 ? "page" : "pages"} ·{" "}
              {doc.chunk_count}{" "}
              {doc.chunk_count === 1 ? "readable section" : "readable sections"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sections viewer"
            className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {loading ? (
            <div className="space-y-3 animate-pulse">
              <div className="h-24 rounded-xl bg-slate-100 dark:bg-slate-800" />
              <div className="h-24 rounded-xl bg-slate-100 dark:bg-slate-800" />
            </div>
          ) : error ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
              {error}
            </div>
          ) : (
            sections.map((sec) => (
              <div
                key={sec.chunk_id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-indigo-700 dark:text-indigo-300">
                    Section {sec.chunk_number + 1} · Page {sec.page}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(sec.text)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Copy
                  </button>
                </div>
                <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {sec.text}
                </p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function DeleteConfirmModal({ doc, deleting, onCancel, onConfirm }) {
  useEffect(() => {
    function onKey(e) {
      if (e.key === "Escape" && !deleting) onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [deleting, onCancel]);

  if (!doc) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-file-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"
        onClick={() => !deleting && onCancel()}
      />
      <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <h3
          id="delete-file-title"
          className="text-lg font-bold text-slate-900 dark:text-white"
        >
          Delete this file?
        </h3>
        <p className="mt-2 text-base leading-relaxed text-slate-600 dark:text-slate-300">
          Are you sure you want to delete{" "}
          <strong className="text-slate-900 dark:text-white">{doc.file_name}</strong>{" "}
          ({doc.chunk_count} {doc.chunk_count === 1 ? "section" : "sections"})? It
          will no longer appear in your search results.
        </p>

        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => onConfirm(doc)}
            className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {deleting ? "Deleting..." : "Yes, delete file"}
          </button>
        </div>
      </div>
    </div>
  );
}

function InlineSectionsPreview({
  doc,
  sections,
  loading,
  error,
  onOpenAll,
  onClose,
}) {
  const previewList = (sections || []).slice(0, 3);

  return (
    <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4 dark:border-indigo-900/50 dark:bg-indigo-950/20">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-bold text-slate-900 dark:text-white">
            Section preview for {doc.file_name}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Showing the first {Math.min(3, sections.length || doc.chunk_count)} of{" "}
            {doc.chunk_count} sections
          </p>
        </div>

        <div className="flex items-center gap-2">
          {doc.chunk_count > 0 && (
            <button
              type="button"
              onClick={() => onOpenAll(doc)}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Read all {doc.chunk_count} sections
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            Hide preview
          </button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-2 animate-pulse">
          <div className="h-16 rounded-lg bg-white/80 dark:bg-slate-800" />
          <div className="h-16 rounded-lg bg-white/80 dark:bg-slate-800" />
        </div>
      ) : error ? (
        <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>
      ) : previewList.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          No preview text available for this file.
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-3">
          {previewList.map((sec) => (
            <div
              key={sec.chunk_id}
              className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
            >
              <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                Section {sec.chunk_number + 1} · Page {sec.page}
              </p>
              <p className="mt-1.5 line-clamp-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {sec.text}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function DocumentsPage({
  documents = [],
  loading = false,
  error = "",
  onRefresh,
}) {
  const toast = useToast();
  const fileInputRef = useRef(null);
  const timersRef = useRef([]);

  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [activeFileName, setActiveFileName] = useState("");
  const [uploadStage, setUploadStage] = useState(0); // 0=reading, 1=splitting, 2=indexing
  const [uploadProgress, setUploadProgress] = useState(0);
  const [loadingSamples, setLoadingSamples] = useState(false);

  const [expandedDocId, setExpandedDocId] = useState(null);
  const [previewCache, setPreviewCache] = useState({});
  const [previewLoadingId, setPreviewLoadingId] = useState(null);
  const [previewErrorMap, setPreviewErrorMap] = useState({});

  const [viewingDoc, setViewingDoc] = useState(null);
  const [confirmDoc, setConfirmDoc] = useState(null);
  const [deleting, setDeleting] = useState(false);

  function clearStageTimers() {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
  }

  useEffect(() => {
    return () => clearStageTimers();
  }, []);

  async function processFiles(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    setUploading(true);
    try {
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        clearStageTimers();
        setActiveFileName(file.name);
        setUploadProgress(0);
        setUploadStage(0);

        await uploadDocument(file, (pct) => {
          const scaledPct = Math.min(35, Math.round(pct * 0.35));
          setUploadProgress(scaledPct);
          if (pct === 100 && timersRef.current.length === 0) {
            setUploadStage(1);
            setUploadProgress(65);
            const t1 = setTimeout(() => {
              setUploadStage(2);
              setUploadProgress(90);
            }, 450);
            timersRef.current.push(t1);
          }
        });

        clearStageTimers();
        setUploadStage(2);
        setUploadProgress(100);
        toast.success(`Added '${file.name}' — it is now searchable!`);
      }

      setPreviewCache({});
      if (typeof onRefresh === "function") {
        await onRefresh();
      }
    } catch (err) {
      toast.error(err.message || "Could not upload file.");
    } finally {
      clearStageTimers();
      setUploading(false);
      setActiveFileName("");
      setUploadProgress(0);
      setUploadStage(0);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  function handleDrop(event) {
    event.preventDefault();
    setIsDragging(false);
    if (!uploading) {
      processFiles(event.dataTransfer.files);
    }
  }

  async function handleTogglePreview(doc) {
    if (expandedDocId === doc.document_id) {
      setExpandedDocId(null);
      return;
    }

    setExpandedDocId(doc.document_id);
    if (previewCache[doc.document_id]) return;

    setPreviewLoadingId(doc.document_id);
    setPreviewErrorMap((prev) => ({ ...prev, [doc.document_id]: "" }));
    try {
      const res = await getDocumentChunks(doc.document_id);
      setPreviewCache((prev) => ({
        ...prev,
        [doc.document_id]: res.chunks || [],
      }));
    } catch (err) {
      setPreviewErrorMap((prev) => ({
        ...prev,
        [doc.document_id]: err.message || "Could not load section preview.",
      }));
    } finally {
      setPreviewLoadingId(null);
    }
  }

  async function handleLoadSamples() {
    setLoadingSamples(true);
    try {
      const res = await loadSampleDocuments();
      toast.success(res.message || "Sample files added.");
      setPreviewCache({});
      if (typeof onRefresh === "function") {
        await onRefresh();
      }
    } catch (err) {
      toast.error(err.message || "Could not load sample files.");
    } finally {
      setLoadingSamples(false);
    }
  }

  async function handleConfirmDelete(doc) {
    setDeleting(true);
    try {
      await deleteDocument(doc.document_id);
      toast.success(`Deleted '${doc.file_name}'.`);
      if (expandedDocId === doc.document_id) {
        setExpandedDocId(null);
      }
      setPreviewCache((prev) => {
        const next = { ...prev };
        delete next[doc.document_id];
        return next;
      });
      setConfirmDoc(null);
      setPreviewCache({});
      if (typeof onRefresh === "function") {
        await onRefresh();
      }
    } catch (err) {
      toast.error(err.message || "Could not delete file.");
    } finally {
      setDeleting(false);
    }
  }

  const friendlyProgressSentence =
    uploadStage === 0
      ? "Reading your file..."
      : uploadStage === 1
      ? "Reading your file... Splitting into sections..."
      : "Reading your file... Splitting into sections... Making it searchable...";

  return (
    <section className="space-y-8 py-2">
      {/* Big Drag and Drop Upload Area */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Drag and drop or choose PDF, TXT, or Markdown files to upload"
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && !uploading) {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => !uploading && fileInputRef.current?.click()}
        className={`cursor-pointer rounded-2xl border-2 border-dashed p-10 sm:p-14 text-center transition ${
          isDragging
            ? "border-indigo-500 bg-indigo-50/80 dark:bg-indigo-950/40"
            : "border-slate-300 bg-white hover:border-indigo-400 hover:bg-slate-50/70 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-indigo-600"
        } ${uploading ? "pointer-events-none opacity-90" : ""}`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.txt,.md"
          onChange={(e) => processFiles(e.target.files)}
          className="hidden"
        />

        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-300">
          <svg
            className="h-8 w-8"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
            />
          </svg>
        </div>

        <h2 className="mt-5 text-2xl font-bold text-slate-900 dark:text-white">
          Drop your files here to make them searchable
        </h2>
        <p className="mx-auto mt-2 max-w-xl text-base text-slate-600 dark:text-slate-300">
          Supports PDF, TXT, and Markdown (.md) files. Uploading the same file again
          updates it cleanly without duplicates.{" "}
          <HelpTooltip
            label="Why no duplicates?"
            text="Each section gets a permanent fingerprint from its file and position, so uploading a newer copy replaces old sections cleanly."
          />
        </p>

        <div className="mt-6 flex flex-col items-center gap-2">
          <button
            type="button"
            disabled={uploading}
            onClick={(e) => {
              e.stopPropagation();
              fileInputRef.current?.click();
            }}
            className="rounded-xl bg-indigo-600 px-6 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
          >
            Choose files from computer
          </button>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Select one or more files from your device so you can search inside them.
          </span>
        </div>

        {/* Friendly 3-Step Upload Progress */}
        {uploading && (
          <div className="mx-auto mt-8 max-w-lg rounded-2xl border border-indigo-200 bg-indigo-50/70 p-5 text-left dark:border-indigo-900/60 dark:bg-indigo-950/40">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                Preparing: {activeFileName}
              </span>
              <span className="text-xs font-semibold tabular-nums text-indigo-700 dark:text-indigo-300">
                {uploadProgress}%
              </span>
            </div>

            <div className="mt-2.5 h-3 w-full overflow-hidden rounded-full bg-white dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>

            <p className="mt-3 text-sm font-semibold text-indigo-800 dark:text-indigo-200">
              {friendlyProgressSentence}
            </p>

            <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
              {PROGRESS_STEPS.map((step, idx) => {
                const isDone = idx < uploadStage;
                const isCurrent = idx === uploadStage;
                return (
                  <div
                    key={step.key}
                    className={`rounded-lg px-2.5 py-1.5 font-medium ${
                      isCurrent
                        ? "bg-indigo-600 text-white"
                        : isDone
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                        : "bg-white/80 text-slate-500 dark:bg-slate-900 dark:text-slate-400"
                    }`}
                  >
                    {isDone ? "✓ " : ""}
                    {step.label}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-base text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Uploaded Files List */}
      <Card>
        <CardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <span>My Documents ({documents.length})</span>
              <HelpTooltip
                align="left"
                label="What are sections?"
                text="Long files are automatically split into short, readable sections so search can jump straight to the exact paragraph you need."
              />
            </span>
          }
          subtitle="Files ready for searching"
          action={
            <div className="flex flex-col items-end gap-1">
              <button
                type="button"
                disabled={loadingSamples}
                onClick={handleLoadSamples}
                className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60 dark:border-indigo-900/60 dark:bg-indigo-950/60 dark:text-indigo-300"
              >
                {loadingSamples ? "Adding samples..." : "Load sample files"}
              </button>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Adds built-in example guides so you can try searching right away.
              </span>
            </div>
          }
        />

        {loading && documents.length === 0 ? (
          <SkeletonTable rows={3} />
        ) : documents.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              No files uploaded yet
            </h3>
            <p className="mx-auto max-w-md text-base text-slate-500 dark:text-slate-400">
              Drop a file into the upload box above—or click{" "}
              <strong>Load sample files</strong> to practice with sample guides.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-base dark:divide-slate-800">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
                  <tr>
                    <th className="px-6 py-3.5 text-left font-semibold">
                      File Name
                    </th>
                    <th className="px-6 py-3.5 text-right font-semibold">
                      Pages
                    </th>
                    <th className="px-6 py-3.5 text-right font-semibold">
                      Sections
                    </th>
                    <th className="px-6 py-3.5 text-left font-semibold">
                      Upload Date
                    </th>
                    <th className="px-6 py-3.5 text-right font-semibold">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-900">
                  {documents.map((doc) => {
                    const isExpanded = expandedDocId === doc.document_id;
                    return (
                      <React.Fragment key={doc.document_id}>
                        <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-6 py-4 font-semibold text-slate-900 dark:text-white">
                            {doc.file_name}
                          </td>
                          <td className="px-6 py-4 text-right tabular-nums text-slate-700 dark:text-slate-300">
                            {doc.page_count}
                          </td>
                          <td className="px-6 py-4 text-right tabular-nums text-slate-700 dark:text-slate-300">
                            {doc.chunk_count}
                          </td>
                          <td className="px-6 py-4 text-sm text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {formatUploadDate(doc.uploaded_at)}
                          </td>
                          <td className="px-6 py-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleTogglePreview(doc)}
                                className={`rounded-xl border px-3.5 py-1.5 text-sm font-semibold transition ${
                                  isExpanded
                                    ? "border-indigo-500 bg-indigo-600 text-white"
                                    : "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-900/60 dark:bg-indigo-950/60 dark:text-indigo-300"
                                }`}
                              >
                                {isExpanded ? "Hide preview" : "Preview sections"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDoc(doc)}
                                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-sm font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300"
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr>
                            <td colSpan={5} className="px-6 py-4 bg-slate-50/50 dark:bg-slate-950/40">
                              <InlineSectionsPreview
                                doc={doc}
                                sections={previewCache[doc.document_id] || []}
                                loading={previewLoadingId === doc.document_id}
                                error={previewErrorMap[doc.document_id] || ""}
                                onOpenAll={setViewingDoc}
                                onClose={() => setExpandedDocId(null)}
                              />
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Short Helper Guide Explaining Every Action Button */}
            <div className="rounded-b-2xl border-t border-slate-200 bg-slate-50/70 px-6 py-4 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
              <p className="font-semibold text-slate-700 dark:text-slate-300 mb-1">
                What each button does:
              </p>
              <ul className="flex flex-wrap gap-x-6 gap-y-1">
                <li>
                  <strong>Choose files from computer:</strong> Upload PDF, TXT, or Markdown files to make them searchable.
                </li>
                <li>
                  <strong>Load sample files:</strong> Add 3 ready-made example files to test search immediately.
                </li>
                <li>
                  <strong>Preview sections:</strong> Peek at the readable parts inside a file (and open all sections if you want).
                </li>
                <li>
                  <strong>Delete:</strong> Remove a file from search after you confirm.
                </li>
              </ul>
            </div>
          </>
        )}
      </Card>

      {viewingDoc && (
        <SectionsViewerModal
          doc={viewingDoc}
          onClose={() => setViewingDoc(null)}
        />
      )}

      {confirmDoc && (
        <DeleteConfirmModal
          doc={confirmDoc}
          deleting={deleting}
          onCancel={() => setConfirmDoc(null)}
          onConfirm={handleConfirmDelete}
        />
      )}
    </section>
  );
}
