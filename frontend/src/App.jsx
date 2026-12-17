import React, { useEffect, useState } from 'react';
import AsinForm from './components/AsinForm';
import ComparisonView from './components/ComparisonView';
import HistoryPanel from './components/HistoryPanel';
import { checkApiHealth, fetchAsinHistory, optimizeListingByAsin } from './services/api';

function App() {
  const [activeAsin, setActiveAsin] = useState('');
  const [hasLoadedHistory, setHasLoadedHistory] = useState(false);
  const [selectedRun, setSelectedRun] = useState(null);
  const [compareRun, setCompareRun] = useState(null);
  const [historyRuns, setHistoryRuns] = useState([]);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [formResetKey, setFormResetKey] = useState(0);
  const [serverOnline, setServerOnline] = useState(null);

  // Check backend & MySQL status once on load via existing /api/health endpoint
  useEffect(() => {
    let active = true;
    checkApiHealth().then((res) => {
      if (active) setServerOnline(res.online);
    });
    return () => {
      active = false;
    };
  }, []);

  // Return to the clean home state for a fresh ASIN search
  function handleResetHome() {
    if (isOptimizing || isLoadingHistory) return;
    setActiveAsin('');
    setHasLoadedHistory(false);
    setSelectedRun(null);
    setCompareRun(null);
    setHistoryRuns([]);
    setStatusMessage('');
    setErrorMessage('');
    setFormResetKey((prev) => prev + 1);
  }

  // Reset stale comparison/history state whenever switching ASINs (including from "All History")
  function resetIfSwitchingAsin(nextAsin) {
    if (activeAsin !== nextAsin) {
      setSelectedRun(null);
      setCompareRun(null);
      setHistoryRuns([]);
      setHasLoadedHistory(false);
    }
  }

  async function handleOptimize(asin) {
    setErrorMessage('');
    setStatusMessage('');
    resetIfSwitchingAsin(asin);
    setCompareRun(null);
    setIsOptimizing(true);
    setActiveAsin(asin);

    try {
      const savedRun = await optimizeListingByAsin(asin);
      setServerOnline(true);
      setSelectedRun(savedRun);
      setHasLoadedHistory(true);
      setStatusMessage(
        `Optimization completed and saved for ASIN ${savedRun.asin} (Run #${savedRun.id}).`
      );

      // Refresh full history for this ASIN so the timeline stays in sync with MySQL
      try {
        const historyData = await fetchAsinHistory(asin);
        setHistoryRuns(historyData.runs || [savedRun]);
      } catch {
        setHistoryRuns((prev) => [
          savedRun,
          ...prev.filter((item) => item.id !== savedRun.id && item.asin === asin),
        ]);
      }
    } catch (err) {
      setErrorMessage(err.message || 'Failed to optimize listing.');
    } finally {
      setIsOptimizing(false);
    }
  }

  async function handleLookupHistory(asin) {
    setErrorMessage('');
    setStatusMessage('');
    resetIfSwitchingAsin(asin);
    setCompareRun(null);
    setIsLoadingHistory(true);
    setActiveAsin(asin);

    try {
      const historyData = await fetchAsinHistory(asin);
      setServerOnline(true);
      const runs = historyData.runs || [];
      setHistoryRuns(runs);
      setHasLoadedHistory(true);
      // Show history cards first; user clicks a card to open Original vs. Optimized
      setSelectedRun(null);
    } catch (err) {
      setHistoryRuns([]);
      setSelectedRun(null);
      setHasLoadedHistory(false);
      setErrorMessage(err.message || 'Failed to load optimization history.');
    } finally {
      setIsLoadingHistory(false);
    }
  }

  function handleSelectRun(run) {
    setSelectedRun(run);
    if (compareRun && (compareRun.id === run.id || compareRun.asin !== run.asin)) {
      setCompareRun(null);
    }
    setStatusMessage('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleToggleCompare(run) {
    if (compareRun && compareRun.id === run.id) {
      setCompareRun(null);
    } else {
      setCompareRun(run);
    }
  }

  const hasContent = Boolean(selectedRun || hasLoadedHistory || isOptimizing || isLoadingHistory);

  return (
    <div className="app-shell">
      <nav className="top-nav" aria-label="Primary Navigation">
        <div className="container nav-inner">
          <button
            type="button"
            className="nav-brand-btn"
            onClick={handleResetHome}
            title="Return to home for a new search"
          >
            <span className="nav-logo" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3l1.9 5.8L20 10.5l-5.2 3.2L16.5 20 12 16.4 7.5 20l1.7-6.3L4 10.5l6.1-1.7L12 3z" />
              </svg>
            </span>
            <span className="nav-brand-text">AI Amazon Listing Optimizer</span>
          </button>

          {serverOnline !== null && (
            <div className={`status-pill ${serverOnline ? 'status-online' : 'status-offline'}`}>
              <span className="status-dot" aria-hidden="true" />
              <span>{serverOnline ? 'Service online' : 'Service offline'}</span>
            </div>
          )}
        </div>
      </nav>

      <main className="container app-main">
        <header className={`hero-section ${hasContent ? 'hero-compact' : ''}`}>
          {!hasContent && (
            <>
              <h1 className="hero-heading">
                Turn any Amazon ASIN
                <span className="hero-accent-line">
                  into high-converting copy
                  <svg className="hero-underline" viewBox="0 0 320 12" fill="none" preserveAspectRatio="none" aria-hidden="true">
                    <path d="M3 9C96 3 224 3 317 9" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
                  </svg>
                </span>
              </h1>
              <p className="hero-subtitle">
                Enter any Amazon ASIN to pull the live listing, craft policy-compliant titles,
                bullets, and high-intent keywords, and compare every optimization side by side.
              </p>
            </>
          )}

          <AsinForm
            key={formResetKey}
            onOptimize={handleOptimize}
            onLookupHistory={handleLookupHistory}
            isOptimizing={isOptimizing}
            isLoadingHistory={isLoadingHistory}
          />
        </header>

        {isOptimizing && (
          <div className="banner banner-info fade-up" role="status">
            <span className="spinner" aria-hidden="true" />
            <span>
              Fetching live product details from Amazon and generating AI-optimized copy...
            </span>
          </div>
        )}

        {statusMessage && !isOptimizing && (
          <div className="banner banner-success fade-up" role="status">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20 6L9 17l-5-5" />
            </svg>
            <span>{statusMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div className="banner banner-error fade-up" role="alert">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <span>{errorMessage}</span>
          </div>
        )}

        {selectedRun ? (
          <div className={`workspace-layout ${hasLoadedHistory && historyRuns.length > 0 ? 'workspace-with-sidebar' : ''}`}>
            <div className="workspace-main">
              <ComparisonView
                run={selectedRun}
                compareRun={compareRun}
                sameAsinRuns={historyRuns.filter((r) => r.asin === selectedRun.asin && r.id !== selectedRun.id)}
                onSelectCompareRun={(nextCompare) => setCompareRun(nextCompare)}
                onClearCompare={() => setCompareRun(null)}
              />
            </div>

            {(hasLoadedHistory || isLoadingHistory) && (
              <aside className="workspace-sidebar">
                <HistoryPanel
                  asin={activeAsin}
                  showPanel={hasLoadedHistory || isLoadingHistory}
                  runs={historyRuns}
                  selectedRunId={selectedRun?.id}
                  selectedRunAsin={selectedRun?.asin}
                  compareRunId={compareRun?.id}
                  onSelectRun={handleSelectRun}
                  onToggleCompare={handleToggleCompare}
                  isLoading={isLoadingHistory}
                  compact
                />
              </aside>
            )}
          </div>
        ) : (
          <HistoryPanel
            asin={activeAsin}
            showPanel={hasLoadedHistory || isLoadingHistory}
            runs={historyRuns}
            selectedRunId={selectedRun?.id}
            selectedRunAsin={selectedRun?.asin}
            compareRunId={compareRun?.id}
            onSelectRun={handleSelectRun}
            onToggleCompare={handleToggleCompare}
            isLoading={isLoadingHistory}
          />
        )}
      </main>
    </div>
  );
}

export default App;
