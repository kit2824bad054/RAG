import React, { useCallback, useEffect, useState } from "react";
import { getHealth, getStats, listDocuments } from "./api/client";
import ComparePage from "./components/ComparePage";
import DocumentsPage from "./components/DocumentsPage";
import EvaluationPage from "./components/EvaluationPage";
import HomePage from "./components/HomePage";
import SearchPage from "./components/SearchPage";
import Sidebar from "./components/Sidebar";
import { ToastProvider } from "./components/ui/ToastProvider";

function AppShell() {
  const [activeTab, setActiveTab] = useState("home");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem("hybrid_rag_theme") === "dark";
    } catch {
      return false;
    }
  });

  const [health, setHealth] = useState(null);
  const [healthError, setHealthError] = useState("");
  const [stats, setStats] = useState(null);
  const [documentsData, setDocumentsData] = useState({
    documents: [],
    total_chunks: 0,
  });
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsError, setDocsError] = useState("");
  const [exampleRequest, setExampleRequest] = useState(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      localStorage.setItem("hybrid_rag_theme", darkMode ? "dark" : "light");
    } catch {
      // ignore storage failures
    }
  }, [darkMode]);

  const refreshSystemState = useCallback(async () => {
    setDocsLoading(true);
    setDocsError("");
    setHealthError("");

    try {
      const [healthRes, docsRes, statsRes] = await Promise.all([
        getHealth(),
        listDocuments(),
        getStats(),
      ]);
      setHealth(healthRes);
      setStats(statsRes);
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

  function handleTryExample(query, mode = "rerank") {
    setExampleRequest({ query, mode, nonce: Date.now() });
    setActiveTab("search");
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Sidebar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        mobileOpen={mobileMenuOpen}
        onOpenMobile={() => setMobileMenuOpen(true)}
        onCloseMobile={() => setMobileMenuOpen(false)}
        health={health}
        healthError={healthError}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((prev) => !prev)}
      />

      <div className="lg:pl-64">
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          {activeTab === "home" && (
            <HomePage
              stats={stats}
              onTryExample={handleTryExample}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === "search" && (
            <SearchPage
              documents={documentsData.documents}
              exampleRequest={exampleRequest}
            />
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
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
}
