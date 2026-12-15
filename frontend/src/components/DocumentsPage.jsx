import React, { useRef, useState } from "react";
import { deleteDocument, uploadDocument } from "../api/client";

export default function DocumentsPage({
  documents = [],
  totalChunks = 0,
  loading = false,
  error = "",
  onRefresh,
}) {
  const fileInputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatus, setUploadStatus] = useState("");
  const [actionError, setActionError] = useState("");
  const [deletingId, setDeletingId] = useState("");

  async function processFiles(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    setUploading(true);
    setActionError("");
    setUploadStatus("");

    try {
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        setUploadProgress(0);
        setUploadStatus(`Uploading (${i + 1}/${files.length}): ${file.name}`);

        const res = await uploadDocument(file, (pct) => {
          setUploadProgress(pct);
          if (pct === 100) {
            setUploadStatus(
              `Chunking & indexing vectors in Qdrant for ${file.name}...`
            );
          }
        });

        setUploadStatus(res.message || `Indexed ${file.name}`);
      }
      if (typeof onRefresh === "function") {
        await onRefresh();
      }
    } catch (err) {
      setActionError(err.message || "File upload failed.");
    } finally {
      setUploading(false);
      setUploadProgress(0);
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

  async function handleDelete(documentId, fileName) {
    setDeletingId(documentId);
    setActionError("");
    try {
      await deleteDocument(documentId);
      setUploadStatus(`Deleted '${fileName}' from Qdrant.`);
      if (typeof onRefresh === "function") {
        await onRefresh();
      }
    } catch (err) {
      setActionError(err.message || `Failed to delete ${fileName}.`);
    } finally {
      setDeletingId("");
    }
  }

  return (
    <section className="space-y-6">
      {/* Drag-and-Drop Upload Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => !uploading && fileInputRef.current?.click()}
        className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition ${
          isDragging
            ? "border-indigo-500 bg-indigo-50/70"
            : "border-slate-300 bg-white hover:border-indigo-400 hover:bg-slate-50/60"
        } ${uploading ? "pointer-events-none opacity-80" : ""}`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.txt,.md"
          onChange={(e) => processFiles(e.target.files)}
          className="hidden"
        />

        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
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

        <h2 className="mt-3 text-base font-semibold text-slate-900">
          Drag & drop PDF, TXT, or MD files here
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          or click to browse · Automatic ~300-token chunking + Dense & BM25 indexing
        </p>

        {uploading && (
          <div className="mx-auto mt-5 max-w-md space-y-2">
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all duration-200"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
            <p className="text-xs font-medium text-indigo-700">
              {uploadProgress}% · {uploadStatus}
            </p>
          </div>
        )}
      </div>

      {uploadStatus && !uploading && !actionError && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {uploadStatus}
        </div>
      )}

      {(actionError || error) && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {actionError || error}
        </div>
      )}

      {/* Indexed Documents Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Indexed Documents ({documents.length})
            </h3>
            <p className="text-xs text-slate-500">
              Total stored chunks in Qdrant: {totalChunks}
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        {loading && documents.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500">
            Loading indexed documents...
          </div>
        ) : documents.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No documents indexed yet. Upload a PDF, TXT, or MD file above to get started.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 text-left font-semibold">File Name</th>
                  <th className="px-5 py-3 text-left font-semibold">Document ID</th>
                  <th className="px-5 py-3 text-right font-semibold">Pages</th>
                  <th className="px-5 py-3 text-right font-semibold">Chunks</th>
                  <th className="px-5 py-3 text-right font-semibold">Tokens</th>
                  <th className="px-5 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {documents.map((doc) => {
                  const isDeleting = deletingId === doc.document_id;
                  return (
                    <tr key={doc.document_id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-medium text-slate-900">
                        {doc.file_name}
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-slate-500">
                        {doc.document_id}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-700">
                        {doc.page_count}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-700">
                        {doc.chunk_count}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-700">
                        {doc.total_tokens}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => handleDelete(doc.document_id, doc.file_name)}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-medium text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                        >
                          {isDeleting ? "Deleting..." : "Delete"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
