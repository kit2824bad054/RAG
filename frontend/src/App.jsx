import React, { useCallback, useEffect, useState } from "react";
import { getHealth, listDocuments, loadSampleDocuments } from "./api/client";
import AboutPage from "./components/AboutPage";
import DocumentsPage from "./components/DocumentsPage";
import EvaluationPage from "./components/EvaluationPage";
import GuidedTour, { TOUR_STORAGE_KEY } from "./components/GuidedTour";
import HomePage from "./components/HomePage";
import SearchPage from "./components/SearchPage";
import TopNavbar from "./components/TopNavbar";
import ErrorBoundary from "./components/ui/ErrorBoundary";
import { ToastProvider, useToast } from "./components/ui/ToastProvider";

function AppShell() {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState("home");
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem("docfinder_theme") === "dark";
    } catch {
      return false;
    }
  });

  const [tourOpen, setTourOpen] = useState(() => {
    try {
      return localStorage.getItem(TOUR_STORAGE_KEY) !== "true";
    } catch {
      return false;
    }
  });

  const [health, setHealth] = useState(null);
  const [healthError, setHealthError] = useState(false);
  const [documents, setDocuments] = useState([]);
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
      localStorage.setItem("docfinder_theme", darkMode ? "dark" : "light");
    } catch {
      // ignore storage failures
    }
  }, [darkMode]);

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
      setSearchFocusNonce((prev) => prev + 1);
    }

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, []);

  const refreshDocuments = useCallback(async () => {
    setDocsLoading(true);
    setDocsError("");
    setHealthError(false);

    try {
      const [healthRes, docsRes] = await Promise.all([
        getHealth(),
        listDocuments(),
      ]);
      setHealth(healthRes);
      setDocuments(docsRes.documents || []);
    } catch (err) {
      setHealthError(true);
      setDocsError(err.message || "Could not connect to the search service.");
    } finally {
      setDocsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshDocuments();
  }, [refreshDocuments]);

  function handleCloseTour() {
    setTourOpen(false);
    try {
      localStorage.setItem(TOUR_STORAGE_KEY, "true");
    } catch {
      // ignore storage failures
    }
  }

  function handleStartTour() {
    setActiveTab("home");
    setTourOpen(true);
  }

  async function handleTrySample(question, mode = "rerank") {
    try {
      const res = await loadSampleDocuments();
      toast.success(res.message || "Sample documents loaded!");
      await refreshDocuments();
      setExampleRequest({ query: question, mode, nonce: Date.now() });
      setActiveTab("search");
    } catch (err) {
      toast.error(err.message || "Could not load sample documents.");
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <TopNavbar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        isReady={health?.status === "ok"}
        isOffline={healthError}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((prev) => !prev)}
        onStartTour={handleStartTour}
      />

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <ErrorBoundary key={activeTab} onReset={() => setActiveTab("home")}>
          {activeTab === "home" && (
            <HomePage onTrySample={handleTrySample} onNavigate={setActiveTab} />
          )}
          {activeTab === "search" && (
            <SearchPage
              documents={documents}
              exampleRequest={exampleRequest}
              focusNonce={searchFocusNonce}
            />
          )}
          {activeTab === "documents" && (
            <DocumentsPage
              documents={documents}
              loading={docsLoading}
              error={docsError}
              onRefresh={refreshDocuments}
            />
          )}
          {activeTab === "evaluation" && <EvaluationPage />}
          {activeTab === "about" && <AboutPage onStartTour={handleStartTour} />}
        </ErrorBoundary>
      </main>

      <GuidedTour
        open={tourOpen}
        onClose={handleCloseTour}
        onNavigateTab={setActiveTab}
      />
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
