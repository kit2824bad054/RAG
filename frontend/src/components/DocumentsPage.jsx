import React, { useEffect, useRef, useState } from "react";
import { deleteDocument, getDocumentChunks, uploadDocument } from "../api/client";
import { Card, CardHeader } from "./ui/Card";
import { SkeletonTable } from "./ui/Skeleton";
import { useToast } from "./ui/ToastProvider";

const PROCESSING_STEPS = [
  { id: "uploading", label: "1. Uploading" },
  { id: "chunking", label: "2. Chunking" },
  { id: "embedding", label: "3. Embedding" },
  { id: "indexing", label: "4. Indexing" },
];

function formatUploadDate(isoString) {
  if (!isoString) return "Indexed prior";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "Indexed";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function DocumentChunksModal({ doc, onClose }) {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [chunks, setChunks] = useState([]);
  const [filterText, setFilterText] = useState("");

  useEffect(() => {
    if (!doc?.document_id) return;
    let active = true;

    async function load() {
      setLoading(true);
      setError("");
      try {
        const res = await getDocumentChunks(doc.document_id);
        if (active) {
          setChunks(res.chunks || []);
        }
      } catch (err) {
        if (active) {
          setError(err.message || "Failed to load chunks.");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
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

  const filteredChunks = chunks.filter((c) => {
    const q = filterText.trim().toLowerCase();
    if (!q) return true;
    return (
      c.text.toLowerCase().includes(q) ||
      `page ${c.page}`.includes(q) ||
      `chunk ${c.chunk_number}`.includes(q)
    );
  });

  async function handleCopy(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied chunk text.");
    } catch {
      toast.error("Failed to copy text.");
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="doc-chunks-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"
        onClick={onClose}
      />

      <div className="relative z-10 flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <h3
              id="doc-chunks-modal-title"
              className="truncate text-base font-bold text-slate-900 dark:text-white"
            >
              Chunks Viewer: {doc.file_name}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {doc.page_count} {doc.page_count === 1 ? "page" : "pages"} · {doc.chunk_count} chunks · {doc.total_tokens} tokens
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            aria-label="Close chunks viewer"
          >
            ✕
          </button>
        </div>

        <div className="border-b border-slate-200 px-5 py-3 dark:border-slate-800">
          <label htmlFor="chunk-filter-input" className="sr-only">
            Filter chunks inside document
          </label>
          <input
            id="chunk-filter-input"
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter chunks by text, page, or chunk number..."
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {loading ? (
            <div className="space-y-3 animate-pulse">
              <div className="h-24 rounded-xl bg-slate-100 dark:bg-slate-800" />
              <div className="h-24 rounded-xl bg-slate-100 dark:bg-slate-800" />
            </div>
          ) : error ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
              {error}
            </div>
          ) : filteredChunks.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No chunks match your filter.
            </div>
          ) : (
            filteredChunks.map((chunk) => (
              <div
                key={chunk.chunk_id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                      Chunk #{chunk.chunk_number}
                    </span>
                    <span className="rounded-md bg-slate-200/70 px-2 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      Page {chunk.page}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {chunk.token_count} tokens · {chunk.char_count} chars
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(chunk.text)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    Copy
                  </button>
                </div>
                <p className="whitespace-pre-line text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {chunk.text}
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
      aria-labelledby="delete-doc-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"
        onClick={() => !deleting && onCancel()}
      />
      <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <h3
          id="delete-doc-modal-title"
          className="text-base font-bold text-slate-900 dark:text-white"
        >
          Delete Document?
        </h3>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          Are you sure you want to delete{" "}
          <strong className="text-slate-900 dark:text-white">{doc.file_name}</strong>{" "}
          and all <strong>{doc.chunk_count}</strong> indexed chunks from Qdrant? This action cannot be undone.
        </p>

        <div className="mt-5 flex justify-end gap-2.5">
          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => onConfirm(doc)}
            className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {deleting ? "Deleting..." : "Confirm Delete"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function DocumentsPage({
  documents = [],
  totalChunks = 0,
  loading = false,
  error = "",
  onRefresh,
}) {
  const toast = useToast();
  const fileInputRef = useRef(null);
  const stageTimersRef = useRef([]);

  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [processingStage, setProcessingStage] = useState("");
  const [uploadStatus, setUploadStatus] = useState("");

  const [viewingDoc, setViewingDoc] = useState(null);
  const [confirmDeleteDoc, setConfirmDeleteDoc] = useState(null);
  const [deleting, setDeleting] = useState(false);

  function clearStageTimers() {
    stageTimersRef.current.forEach((id) => clearTimeout(id));
    stageTimersRef.current = [];
  }

  useEffect(() => () => clearStageTimers(), []);

  async function processFiles(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    setUploading(true);
    setUploadStatus("");

    try {
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        clearStageTimers();
        setUploadProgress(0);
        setProcessingStage("uploading");
        setUploadStatus(`Uploading (${i + 1}/${files.length}): ${file.name}`);

        const res = await uploadDocument(file, (pct) => {
          setUploadProgress(pct);
          if (pct === 100) {
            setProcessingStage("chunking");
            setUploadStatus(`Chunking '${file.name}' into ~300-token passages...`);
            const t1 = setTimeout(() => {
              setProcessingStage("embedding");
              setUploadStatus(`Generating BGE-small & BM25 vectors for '${file.name}'...`);
            }, 350);
            const t2 = setTimeout(() => {
              setProcessingStage("indexing");
              setUploadStatus(`Indexing chunks into Qdrant for '${file.name}'...`);
            }, 900);
            stageTimersRef.current.push(t1, t2);
          }
        });

        clearStageTimers();
        setProcessingStage("done");
        const msg = res.message || `Indexed ${file.name}`;
        setUploadStatus(msg);
        toast.success(msg);
      }

      if (typeof onRefresh === "function") {
        await onRefresh();
      }
    } catch (err) {
      clearStageTimers();
      toast.error(err.message || "File upload failed.");
    } finally {
      setUploading(false);
      setUploadProgress(0);
      setProcessingStage("");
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

  async function handleConfirmDelete(doc) {
    setDeleting(true);
    try {
      await deleteDocument(doc.document_id);
      toast.success(`Deleted '${doc.file_name}' from Qdrant.`);
      setConfirmDeleteDoc(null);
      if (typeof onRefresh === "function") {
        await onRefresh();
      }
    } catch (err) {
      toast.error(err.message || `Failed to delete ${doc.file_name}.`);
    } finally {
      setDeleting(false);
    }
  }

  const stageOrder = ["uploading", "chunking", "embedding", "indexing"];
  const activeStageIdx = stageOrder.indexOf(processingStage);

  return (
    <section className="space-y-6">
      {/* Drag-and-Drop Upload Zone */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload PDF, TXT, or MD documents"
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
        className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition ${
          isDragging
            ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40"
            : "border-slate-300 bg-white hover:border-indigo-400 hover:bg-slate-50/60 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-indigo-600 dark:hover:bg-slate-800/40"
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

        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-300">
          <svg
            className="h-6 w-6"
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

        <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
          Drag & drop PDF, TXT, or MD files here
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          or click / press Enter to browse · Automatic ~300-token chunking + Dense & BM25 indexing
        </p>

        {uploading && (
          <div className="mx-auto mt-5 max-w-xl space-y-3">
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all duration-200"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>

            <div className="grid grid-cols-4 gap-2 text-[11px]">
              {PROCESSING_STEPS.map((st, idx) => {
                const isDone = activeStageIdx > idx;
                const isCurrent = activeStageIdx === idx;
                return (
                  <div
                    key={st.id}
                    className={`rounded-lg border px-2 py-1 font-medium ${
                      isCurrent
                        ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/70 dark:text-indigo-200"
                        : isDone
                        ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                        : "border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-500"
                    }`}
                  >
                    {st.label}
                  </div>
                );
              })}
            </div>

            <p className="text-xs font-medium text-indigo-700 dark:text-indigo-300">
              {uploadProgress}% · {uploadStatus}
            </p>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Indexed Documents Table */}
      <Card className="overflow-hidden">
        <CardHeader
          title={`Indexed Documents (${documents.length})`}
          subtitle={`Total stored chunks in Qdrant: ${totalChunks}`}
          action={
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>
          }
        />

        {loading && documents.length === 0 ? (
          <SkeletonTable rows={4} />
        ) : documents.length === 0 ? (
          <div className="p-10 text-center">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              No Documents Indexed Yet
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-xs text-slate-500 dark:text-slate-400">
              Drop any <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">.pdf</code>,{" "}
              <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">.txt</code>, or{" "}
              <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">.md</code> file in the upload area above
              (you can try the sample files inside <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">data/sample_docs/</code>).
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-800">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3 text-left font-semibold">File Name</th>
                  <th className="px-5 py-3 text-right font-semibold">Pages</th>
                  <th className="px-5 py-3 text-right font-semibold">Chunks</th>
                  <th className="px-5 py-3 text-right font-semibold">Tokens</th>
                  <th className="px-5 py-3 text-left font-semibold">Upload Date</th>
                  <th className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-900">
                {documents.map((doc) => (
                  <tr
                    key={doc.document_id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {doc.file_name}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {doc.document_id}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right text-slate-700 dark:text-slate-300">
                      {doc.page_count}
                    </td>
                    <td className="px-5 py-3 text-right text-slate-700 dark:text-slate-300">
                      {doc.chunk_count}
                    </td>
                    <td className="px-5 py-3 text-right text-slate-700 dark:text-slate-300">
                      {doc.total_tokens}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {formatUploadDate(doc.uploaded_at)}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setViewingDoc(doc)}
                          className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-900/60 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
                        >
                          View chunks
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteDoc(doc)}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-medium text-rose-700 transition hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300 dark:hover:bg-rose-900/60"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {viewingDoc && (
        <DocumentChunksModal
          doc={viewingDoc}
          onClose={() => setViewingDoc(null)}
        />
      )}

      {confirmDeleteDoc && (
        <DeleteConfirmModal
          doc={confirmDeleteDoc}
          deleting={deleting}
          onCancel={() => setConfirmDeleteDoc(null)}
          onConfirm={handleConfirmDelete}
        />
      )}
    </section>
  );
}
