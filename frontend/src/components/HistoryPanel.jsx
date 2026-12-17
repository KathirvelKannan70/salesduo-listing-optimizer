import React from 'react';

function formatTimestamp(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// Extracts a concise, scannable product name from verbose Amazon listing titles
function getShortProductName(fullTitle) {
  const cleaned = (fullTitle || '').trim();
  if (!cleaned) return 'Untitled Product';

  // Split off long spec lists after ':' (e.g. "Apple iPhone 17e 256 GB: 15.40 cm...")
  const beforeColon = cleaned.split(':')[0].trim();
  if (beforeColon.length >= 10 && beforeColon.length <= 52) {
    return beforeColon;
  }

  // For pipe-separated titles (e.g. "OnePlus Nord CE6 | 8GB+256GB | Pitch Black...")
  if (cleaned.includes('|')) {
    const parts = cleaned
      .split('|')
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length >= 2 && `${parts[0]} · ${parts[1]}`.length <= 48) {
      return `${parts[0]} · ${parts[1]}`;
    }
    if (parts[0] && parts[0].length <= 52) {
      return parts[0];
    }
  }

  // Fallback: trim cleanly on a word boundary
  if (cleaned.length <= 48) return cleaned;
  return `${cleaned.slice(0, 48).replace(/\s+\S*$/, '')}…`;
}

function HistoryPanel({
  asin,
  showPanel,
  runs,
  selectedRunId,
  selectedRunAsin,
  compareRunId,
  onSelectRun,
  onToggleCompare,
  isLoading,
  compact = false,
}) {
  if (!showPanel) {
    return null;
  }

  const isAllHistory = !asin;

  // Compact sidebar mode alongside ComparisonView
  if (compact) {
    return (
      <section className="history-sidebar fade-up" aria-label="Optimization History">
        <div className="sidebar-header">
          <h2 className="sidebar-title">History</h2>
          <p className="sidebar-subtitle">
            {runs.length} {runs.length === 1 ? 'run' : 'runs'}
            {asin ? (
              <>
                {' '}
                for <strong className="mono-inline">{asin}</strong>
              </>
            ) : (
              ' · newest first'
            )}
          </p>
        </div>

        {isLoading ? (
          <p className="history-state">Loading history...</p>
        ) : runs.length === 0 ? (
          <div className="history-empty">
            <p>No prior runs yet.</p>
          </div>
        ) : (
          <div className="sidebar-list" role="list">
            {runs.map((run) => {
              const isSelected = run.id === selectedRunId;
              const isCompared = run.id === compareRunId;
              const canCompare = !isSelected && selectedRunAsin && run.asin === selectedRunAsin;
              const fullTitle = run.original.title || run.optimized.title;
              const shortName = getShortProductName(fullTitle);

              return (
                <div
                  key={run.id}
                  role="listitem"
                  className={`sidebar-run-card ${isSelected ? 'sidebar-run-active' : ''} ${
                    isCompared ? 'sidebar-run-compared' : ''
                  }`}
                >
                  <div
                    className="sidebar-run-clickable"
                    role="button"
                    tabIndex={0}
                    title={fullTitle}
                    onClick={() => onSelectRun(run)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectRun(run);
                      }
                    }}
                  >
                    <div className="sidebar-run-top">
                      <span className="sidebar-run-title">
                        Run #{run.id}
                        {isAllHistory && <span className="sidebar-asin-mini">{run.asin}</span>}
                      </span>
                      <span className="sidebar-run-time">{formatTimestamp(run.createdAt)}</span>
                    </div>

                    <div className="sidebar-run-body">
                      {run.imageUrl && (
                        <div className="sidebar-thumb-box">
                          <img
                            src={run.imageUrl}
                            alt={shortName}
                            className="product-thumb-img"
                            loading="lazy"
                            onError={(e) => {
                              e.currentTarget.parentElement.style.display = 'none';
                            }}
                          />
                        </div>
                      )}
                      <div className="sidebar-run-copy">
                        <p className="sidebar-run-preview">{shortName}</p>
                      </div>
                    </div>
                  </div>

                  {canCompare && (
                    <div className="sidebar-compare-row">
                      <button
                        type="button"
                        className="copy-link-btn"
                        onClick={() => onToggleCompare(run)}
                      >
                        {isCompared ? 'Exit compare' : 'Compare with active'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    );
  }

  // Compact ASIN + Short Product Name cards when clicking View History directly
  return (
    <section className="card history-card fade-up" aria-label="Optimization History">
      <div className="history-header">
        <div>
          <h2 className="section-title">
            {isAllHistory ? 'Saved Optimization History' : 'Optimization History'}
          </h2>
          <p className="history-subtitle">
            {isAllHistory ? (
              <>
                {runs.length} {runs.length === 1 ? 'saved run' : 'saved runs'} &middot; Click any
                product to view Original vs. AI-Optimized
              </>
            ) : (
              <>
                {runs.length} {runs.length === 1 ? 'saved run' : 'saved runs'} for{' '}
                <strong className="mono-inline">{asin}</strong>
              </>
            )}
          </p>
        </div>
      </div>

      {isLoading ? (
        <p className="history-state">Loading optimization history...</p>
      ) : runs.length === 0 ? (
        <div className="history-empty">
          {isAllHistory ? (
            <p>No optimization runs have been saved yet.</p>
          ) : (
            <p>
              No previous optimization runs found for <strong>{asin}</strong>.
            </p>
          )}
          <p className="history-empty-hint">
            Enter an ASIN and click <strong>Optimize Listing</strong> above to create the first run.
          </p>
        </div>
      ) : (
        <div className="history-grid" role="list">
          {runs.map((run) => {
            const isSelected = run.id === selectedRunId;
            const fullTitle = run.original.title || run.optimized.title;
            const shortName = getShortProductName(fullTitle);

            return (
              <button
                key={run.id}
                type="button"
                role="listitem"
                title={fullTitle}
                className={`history-mini-card ${isSelected ? 'history-item-active' : ''}`}
                onClick={() => onSelectRun(run)}
              >
                {run.imageUrl && (
                  <div className="history-mini-thumb">
                    <img
                      src={run.imageUrl}
                      alt={shortName}
                      className="product-thumb-img"
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.parentElement.style.display = 'none';
                      }}
                    />
                  </div>
                )}

                <div className="history-mini-info">
                  <div className="history-mini-top">
                    <span className="asin-tag">{run.asin}</span>
                    <span className="history-mini-meta">
                      Run #{run.id} &middot; {formatTimestamp(run.createdAt)}
                    </span>
                  </div>
                  <div className="history-mini-name">{shortName}</div>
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
