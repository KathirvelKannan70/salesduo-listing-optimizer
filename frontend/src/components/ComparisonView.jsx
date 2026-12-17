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

function ComparisonView({ run }) {
  if (!run) {
    return null;
  }

  const { asin, id, createdAt, original, optimized } = run;

  return (
    <section className="card comparison-card" aria-label="Listing Comparison">
      <div className="comparison-header">
        <div>
          <h2 className="section-title">Side-by-Side Comparison</h2>
          <p className="comparison-meta">
            ASIN: <strong>{asin}</strong>
            {id ? <> &middot; Run #{id}</> : null}
            {createdAt ? <> &middot; {formatTimestamp(createdAt)}</> : null}
          </p>
        </div>
      </div>

      {/* Column headers */}
      <div className="comparison-grid comparison-col-headers">
        <div className="col-badge col-badge-original">Original Listing</div>
        <div className="col-badge col-badge-optimized">AI-Optimized Listing</div>
      </div>

      {/* Product Title */}
      <div className="comparison-block">
        <h3 className="block-label">Product Title</h3>
        <div className="comparison-grid">
          <div className="panel panel-original">
            <span className="mobile-panel-label">Original</span>
            <p className="title-text">{original.title || 'Not available'}</p>
          </div>
          <div className="panel panel-optimized">
            <span className="mobile-panel-label mobile-panel-label-ai">AI-Optimized</span>
            <p className="title-text">{optimized.title}</p>
          </div>
        </div>
      </div>

      {/* Bullet Points */}
      <div className="comparison-block">
        <h3 className="block-label">Bullet Points</h3>
        <div className="comparison-grid">
          <div className="panel panel-original">
            <span className="mobile-panel-label">Original</span>
            {original.bullets && original.bullets.length > 0 ? (
              <ul className="bullet-list">
                {original.bullets.map((bullet, idx) => (
                  <li key={idx}>{bullet}</li>
                ))}
              </ul>
            ) : (
              <p className="muted-empty">No bullet points were present on the original page.</p>
            )}
          </div>

          <div className="panel panel-optimized">
            <span className="mobile-panel-label mobile-panel-label-ai">AI-Optimized</span>
            <ul className="bullet-list">
              {(optimized.bullets || []).map((bullet, idx) => (
                <li key={idx}>{bullet}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Product Description */}
      <div className="comparison-block">
        <h3 className="block-label">Product Description</h3>
        <div className="comparison-grid">
          <div className="panel panel-original">
            <span className="mobile-panel-label">Original</span>
            {original.description ? (
              <p className="description-text">{original.description}</p>
            ) : (
              <p className="muted-empty">
                No product description was present on the original page.
              </p>
            )}
          </div>

          <div className="panel panel-optimized">
            <span className="mobile-panel-label mobile-panel-label-ai">AI-Optimized</span>
            <p className="description-text">{optimized.description}</p>
          </div>
        </div>
      </div>

      {/* Suggested Keywords (3-5) */}
      <div className="keywords-section">
        <h3 className="block-label">Suggested Keywords</h3>
        <div className="keyword-list">
          {(optimized.suggestedKeywords || []).map((keyword, idx) => (
            <span key={idx} className="keyword-pill">
              {keyword}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

export default ComparisonView;
