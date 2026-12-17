import React, { useState } from 'react';
import AsinForm from './components/AsinForm';
import ComparisonView from './components/ComparisonView';
import HistoryPanel from './components/HistoryPanel';
import { fetchAsinHistory, optimizeListingByAsin } from './services/api';

function App() {
  const [activeAsin, setActiveAsin] = useState('');
  const [selectedRun, setSelectedRun] = useState(null);
  const [historyRuns, setHistoryRuns] = useState([]);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  async function handleOptimize(asin) {
    setErrorMessage('');
    setStatusMessage('');
    setIsOptimizing(true);
    setActiveAsin(asin);

    try {
      const savedRun = await optimizeListingByAsin(asin);
      setSelectedRun(savedRun);
      setStatusMessage(
        `Optimization completed and saved for ASIN ${savedRun.asin} (Run #${savedRun.id}).`
      );

      // Refresh full history for this ASIN so the timeline stays in sync with MySQL
      try {
        const historyData = await fetchAsinHistory(asin);
        setHistoryRuns(historyData.runs || [savedRun]);
      } catch {
        // Keep the newly saved run visible even if the follow-up history fetch fails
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
    setIsLoadingHistory(true);
    setActiveAsin(asin);

    try {
      const historyData = await fetchAsinHistory(asin);
      const runs = historyData.runs || [];
      setHistoryRuns(runs);

      if (runs.length > 0) {
        setSelectedRun(runs[0]);
      } else {
        setSelectedRun(null);
      }
    } catch (err) {
      setHistoryRuns([]);
      setSelectedRun(null);
      setErrorMessage(err.message || 'Failed to load optimization history.');
    } finally {
      setIsLoadingHistory(false);
    }
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="container">
          <h1 className="app-title">AI Amazon Listing Optimizer</h1>
          <p className="app-subtitle">
            Fetch a live Amazon product listing by ASIN, generate compliant AI copy, and track
            optimization history over time.
          </p>
        </div>
      </header>

      <main className="container app-main">
        <AsinForm
          onOptimize={handleOptimize}
          onLookupHistory={handleLookupHistory}
          isOptimizing={isOptimizing}
          isLoadingHistory={isLoadingHistory}
        />

        {isOptimizing && (
          <div className="banner banner-info" role="status">
            Fetching product details from Amazon and generating AI optimizations...
          </div>
        )}

        {statusMessage && !isOptimizing && (
          <div className="banner banner-success" role="status">
            {statusMessage}
          </div>
        )}

        {errorMessage && (
          <div className="banner banner-error" role="alert">
            {errorMessage}
          </div>
        )}

        <ComparisonView run={selectedRun} />

        <HistoryPanel
          asin={activeAsin}
          runs={historyRuns}
          selectedRunId={selectedRun?.id}
          onSelectRun={(run) => {
            setSelectedRun(run);
            setStatusMessage('');
          }}
          isLoading={isLoadingHistory}
        />
      </main>
    </div>
  );
}

export default App;
