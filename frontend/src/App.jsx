import React, { useCallback, useEffect, useState } from "react";
import { getHealth, getStats, listDocuments } from "./api/client";
import AboutPage from "./components/AboutPage";
import ComparePage from "./components/ComparePage";
import DashboardPage from "./components/DashboardPage";
import DocumentsPage from "./components/DocumentsPage";
import EvaluationPage from "./components/EvaluationPage";
import HomePage from "./components/HomePage";
import PlaygroundPage from "./components/PlaygroundPage";
import SearchPage from "./components/SearchPage";
import Sidebar from "./components/Sidebar";
import ErrorBoundary from "./components/ui/ErrorBoundary";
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
  const [searchFocusNonce, setSearchFocusNonce] = useState(0);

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

  // Global "/" shortcut to jump to Search and focus the query input
  useEffect(() => {
    function handleGlobalKeyDown(event) {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const target = event.target;
      const tagName = target?.tagName?.toUpperCase();
      if (
        tagName === "INPUT" ||
        tagName === "TEXTAREA" ||
        tagName === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }
      event.preventDefault();
      setActiveTab("search");
      setMobileMenuOpen(false);
      setSearchFocusNonce((prev) => prev + 1);
    }

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, []);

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
          <ErrorBoundary key={activeTab} onReset={() => setActiveTab("home")}>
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
                focusNonce={searchFocusNonce}
              />
            )}
            {activeTab === "compare" && <ComparePage />}
            {activeTab === "playground" && <PlaygroundPage />}
            {activeTab === "documents" && (
              <DocumentsPage
                documents={documentsData.documents}
                totalChunks={documentsData.total_chunks}
                loading={docsLoading}
                error={docsError}
                onRefresh={refreshSystemState}
              />
            )}
            {activeTab === "dashboard" && <DashboardPage />}
            {activeTab === "evaluation" && <EvaluationPage />}
            {activeTab === "about" && <AboutPage />}
          </ErrorBoundary>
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
