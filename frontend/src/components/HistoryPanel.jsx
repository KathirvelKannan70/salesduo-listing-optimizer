import React from 'react';

function formatTimestamp(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function HistoryPanel({ asin, runs, selectedRunId, onSelectRun, isLoading }) {
  if (!asin && !isLoading) {
    return null;
  }

  return (
    <section className="card history-card" aria-label="Optimization History">
      <div className="history-header">
        <div>
          <h2 className="section-title">Optimization History</h2>
          {asin && (
            <p className="history-subtitle">
              Saved runs for <strong>{asin}</strong> ({runs.length}{' '}
              {runs.length === 1 ? 'run' : 'runs'})
            </p>
          )}
        </div>
      </div>

      {isLoading ? (
        <p className="history-state">Loading optimization history...</p>
      ) : runs.length === 0 ? (
        <div className="history-empty">
          <p>
            No previous optimization runs found for <strong>{asin}</strong>.
          </p>
          <p className="history-empty-hint">
            Click <strong>Optimize Listing</strong> above to create and save the first run.
          </p>
        </div>
      ) : (
        <div className="history-list" role="list">
          {runs.map((run, index) => {
            const isSelected = run.id === selectedRunId;
            return (
              <button
                key={run.id}
                type="button"
                className={`history-item ${isSelected ? 'history-item-active' : ''}`}
                onClick={() => onSelectRun(run)}
              >
                <div className="history-item-top">
                  <span className="history-run-label">
                    Run #{run.id}
                    {index === 0 && <span className="latest-tag">Latest</span>}
                  </span>
                  <span className="history-timestamp">
                    {formatTimestamp(run.createdAt)}
                  </span>
                </div>
                <p className="history-preview">{run.optimized.title}</p>
                <div className="history-keywords-preview">
                  {(run.optimized.suggestedKeywords || []).join(' · ')}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default HistoryPanel;
