import React, { useCallback, useEffect, useState } from "react";
import { getHealth, listDocuments } from "./api/client";
import ComparePage from "./components/ComparePage";
import DocumentsPage from "./components/DocumentsPage";
import EvaluationPage from "./components/EvaluationPage";
import Header from "./components/Header";
import SearchPage from "./components/SearchPage";

export default function App() {
  const [activeTab, setActiveTab] = useState("search");
  const [health, setHealth] = useState(null);
  const [healthError, setHealthError] = useState("");
  const [documentsData, setDocumentsData] = useState({
    documents: [],
    total_chunks: 0,
  });
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsError, setDocsError] = useState("");

  const refreshSystemState = useCallback(async () => {
    setDocsLoading(true);
    setDocsError("");
    setHealthError("");

    try {
      const [healthRes, docsRes] = await Promise.all([
        getHealth(),
        listDocuments(),
      ]);
      setHealth(healthRes);
      setDocumentsData({
        documents: docsRes.documents || [],
        total_chunks: docsRes.total_chunks || 0,
      });
    } catch (err) {
      const msg = err.message || "Could not reach backend API.";
      setHealthError(msg);
      setDocsError(msg);
    } finally {
      setDocsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSystemState();
  }, [refreshSystemState]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        health={health}
        healthError={healthError}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {activeTab === "search" && (
          <SearchPage documents={documentsData.documents} />
        )}
        {activeTab === "compare" && <ComparePage />}
        {activeTab === "documents" && (
          <DocumentsPage
            documents={documentsData.documents}
            totalChunks={documentsData.total_chunks}
            loading={docsLoading}
            error={docsError}
            onRefresh={refreshSystemState}
          />
        )}
        {activeTab === "evaluation" && <EvaluationPage />}
      </main>
    </div>
  );
}
