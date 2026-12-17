const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8000";

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  let data = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    data = await response.json();
  } else {
    const text = await response.text();
    data = { detail: text || response.statusText };
  }

  if (!response.ok) {
    const message =
      (data && (data.detail || data.message)) ||
      `Request failed with status ${response.status}`;
    throw new Error(typeof message === "string" ? message : JSON.stringify(message));
  }

  return data;
}

export function getHealth() {
  return request("/health");
}

export function getStats() {
  return request("/stats");
}

export function searchDocuments({
  query,
  mode = "rerank",
  limit = 5,
  filters = null,
  settings = null,
}) {
  const body = { query, mode, limit };
  if (filters && (filters.file_name || filters.document_id || filters.page)) {
    body.filters = filters;
  }
  if (settings) {
    body.settings = settings;
  }
  return request("/search", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function searchTrace({
  query,
  limit = 5,
  filters = null,
  settings = null,
}) {
  const body = { query, limit };
  if (filters && (filters.file_name || filters.document_id || filters.page)) {
    body.filters = filters;
  }
  if (settings) {
    body.settings = settings;
  }
  return request("/search/trace", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function compareSearch({
  query,
  limit = 5,
  filters = null,
  settings = null,
}) {
  const body = { query, limit };
  if (filters && (filters.file_name || filters.document_id || filters.page)) {
    body.filters = filters;
  }
  if (settings) {
    body.settings = settings;
  }
  return request("/compare", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function getSearchSettings() {
  return request("/search/settings");
}

export function updateSearchSettings(settings) {
  return request("/search/settings", {
    method: "POST",
    body: JSON.stringify(settings),
  });
}

export function listDocuments() {
  return request("/documents");
}

export function getDocumentChunks(documentId) {
  return request(`/documents/${encodeURIComponent(documentId)}/chunks`);
}

export function deleteDocument(documentId) {
  return request(`/documents/${encodeURIComponent(documentId)}`, {
    method: "DELETE",
  });
}

export function submitFeedback({ query, chunk_id, label, mode = null }) {
  return request("/feedback", {
    method: "POST",
    body: JSON.stringify({ query, chunk_id, label, mode }),
  });
}

export function getHistory() {
  return request("/history");
}

export function getMetrics() {
  return request("/metrics");
}

export function loadSampleDocuments() {
  return request("/samples/load", {
    method: "POST",
  });
}

export function uploadDocument(file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE_URL}/upload`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && typeof onProgress === "function") {
        const percent = Math.round((event.loaded / event.total) * 100);
        onProgress(percent);
      }
    };

    xhr.onload = () => {
      let parsed = null;
      try {
        parsed = JSON.parse(xhr.responseText || "{}");
      } catch {
        parsed = { detail: xhr.statusText || "Upload failed" };
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(parsed);
      } else {
        reject(new Error(parsed.detail || parsed.message || `Upload error (${xhr.status})`));
      }
    };

    xhr.onerror = () => {
      reject(new Error("Network error while uploading file. Is the FastAPI backend running?"));
    };

    const formData = new FormData();
    formData.append("file", file);
    xhr.send(formData);
  });
}

export { API_BASE_URL };
