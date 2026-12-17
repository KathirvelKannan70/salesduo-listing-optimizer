import React, { useState } from 'react';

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

function formatLatency(ms) {
  if (!Number.isFinite(ms)) return null;
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`;
}

function formatDelta(delta) {
  if (delta > 0) return `+${delta}`;
  return String(delta);
}

// Clean circular SVG score gauge for Original and AI-Optimized quality scores
function ScoreRing({ score, variant = 'original' }) {
  const safeScore = Math.max(0, Math.min(100, Number(score) || 0));
  const radius = 17;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (safeScore / 100) * circumference;

  return (
    <div className="score-ring" aria-hidden="true">
      <svg width="42" height="42" viewBox="0 0 42 42">
        <circle className="score-ring-track" cx="21" cy="21" r={radius} />
        <circle
          className={`score-ring-progress ${
            variant === 'optimized' ? 'score-ring-ai' : 'score-ring-original'
          }`}
          cx="21"
          cy="21"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <span className={`score-ring-text ${variant === 'optimized' ? 'score-ring-text-ai' : ''}`}>
        {safeScore}
      </span>
    </div>
  );
}

// Compact visual meter comparing character length against Amazon's 200-char title limit
function TitleLengthBar({ length, compareToLength = null, variant = 'original' }) {
  const limit = 200;
  const percent = Math.min(100, Math.round((length / limit) * 100));
  const diff = compareToLength !== null ? length - compareToLength : null;
  const diffLabel =
    diff === null
      ? null
      : diff === 0
        ? 'No change'
        : `${diff > 0 ? '+' : ''}${diff} chars`;

  return (
    <div className="length-meter">
      <div className="length-track" aria-hidden="true">
        <div
          className={`length-fill ${
            length > limit
              ? 'length-fill-over'
              : variant === 'optimized'
                ? 'length-fill-ai'
                : 'length-fill-original'
          }`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <div className="length-meter-bottom">
        <span className="length-count">
          {length} of {limit} characters
        </span>
        {diffLabel && (
          <span
            className={`length-diff-badge ${
              diff === 0 ? 'length-diff-neutral' : 'length-diff-changed'
            }`}
          >
            {diffLabel}
          </span>
        )}
      </div>
    </div>
  );
}

function CopyButton({ text, label = 'Copy' }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button type="button" className="copy-link-btn" onClick={handleCopy}>
      {copied ? 'Copied' : label}
    </button>
  );
}

function ComparisonView({ run, compareRun, sameAsinRuns = [], onSelectCompareRun, onClearCompare }) {
  if (!run) {
    return null;
  }

  const isRunDiff = Boolean(compareRun && compareRun.id !== run.id);
  const { asin, canonicalAsin, imageUrl, id, createdAt, original, optimized, quality, metadata } = run;
  const latencyLabel = formatLatency(metadata?.latencyMs);

  // Left pane shows either Original listing or a selected prior Run for run-to-run diffing
  const leftCopy = isRunDiff ? compareRun.optimized : original;
  const leftScore = isRunDiff ? compareRun.quality?.optimizedScore : quality?.originalScore;
  const leftIssues = isRunDiff
    ? compareRun.quality?.optimizedChecks?.complianceIssues || []
    : quality?.originalChecks?.complianceIssues || [];

  const rightScore = quality?.optimizedScore;
  const rightIssues = quality?.optimizedChecks?.complianceIssues || [];
  const scoreDelta =
    Number.isFinite(rightScore) && Number.isFinite(leftScore) ? rightScore - leftScore : null;

  function handleLeftSelectChange(event) {
    const val = event.target.value;
    if (val === 'original') {
      onClearCompare();
      return;
    }
    const target = sameAsinRuns.find((item) => String(item.id) === val);
    if (target && onSelectCompareRun) {
      onSelectCompareRun(target);
    }
  }

  return (
    <section className="comparison-wrapper fade-up" aria-label="Listing Comparison">
      {/* Compact Run Header above the unified comparison table */}
      <div className="run-summary-bar">
        <div className="run-summary-identity">
          {imageUrl && (
            <div className="product-thumb-box">
              <img
                src={imageUrl}
                alt={original.title || `Product ${asin}`}
                className="product-thumb-img"
                loading="lazy"
                onError={(e) => {
                  e.currentTarget.parentElement.style.display = 'none';
                }}
              />
            </div>
          )}
          <div className="run-summary-left">
            <div className="run-summary-title-row">
              <span className="asin-tag">{asin}</span>
              {canonicalAsin && (
                <span className="meta-pill">Canonical: {canonicalAsin}</span>
              )}
              <span className="run-summary-id">Run #{id}</span>
              {createdAt && <span className="run-summary-time">{formatTimestamp(createdAt)}</span>}
            </div>
            <div className="run-summary-sub">
              {metadata?.model && <span>Generated by <strong>{metadata.model}</strong></span>}
              {metadata?.promptVersion && <span> &middot; Prompt {metadata.promptVersion}</span>}
              {latencyLabel && <span> &middot; {latencyLabel}</span>}
            </div>
          </div>
        </div>

        {/* Compact Score Summary */}
        {quality && (
          <div className="run-score-compact">
            <ScoreRing score={leftScore} variant="original" />
            <span className="score-arrow" aria-hidden="true">&rarr;</span>
            <ScoreRing score={rightScore} variant="optimized" />
            {scoreDelta !== null && (
              <span
                className={`delta-chip ${scoreDelta >= 0 ? 'delta-positive' : 'delta-negative'}`}
              >
                {formatDelta(scoreDelta)} pts
              </span>
            )}
          </div>
        )}
      </div>

      {/* Single Unified Continuous Two-Column Comparison Card */}
      <div className="unified-card">
        {/* Sticky-feel column header row */}
        <div className="unified-row unified-head-row">
          <div className="unified-cell unified-cell-left unified-head-cell">
            {sameAsinRuns.length > 0 ? (
              <select
                className="compare-select"
                aria-label="Choose baseline to compare against"
                value={isRunDiff ? String(compareRun.id) : 'original'}
                onChange={handleLeftSelectChange}
              >
                <option value="original">Original listing</option>
                {sameAsinRuns.map((prevRun) => (
                  <option key={prevRun.id} value={String(prevRun.id)}>
                    Run #{prevRun.id} ({formatTimestamp(prevRun.createdAt)})
                  </option>
                ))}
              </select>
            ) : (
              <span className="col-heading-left">Original listing</span>
            )}

            <span className={`check-pill ${leftIssues.length === 0 ? 'check-pill-neutral' : 'check-pill-warn'}`}>
              {leftIssues.length === 0
                ? `Score ${leftScore ?? '—'}/100`
                : `${leftIssues.length} ${leftIssues.length === 1 ? 'issue' : 'issues'}`}
            </span>
          </div>

          <div className="unified-cell unified-cell-right unified-head-cell">
            <span className="col-heading-right">AI-Optimized &middot; Run #{id}</span>
            <span className={`check-pill ${rightIssues.length === 0 ? 'check-pill-pass' : 'check-pill-warn'}`}>
              {rightIssues.length === 0
                ? 'Passes all checks'
                : `${rightIssues.length} flag(s)`}
            </span>
          </div>
        </div>

        {/* Row 1: Title */}
        <div className="unified-row">
          <div className="unified-cell unified-cell-left">
            <div className="cell-section-top">
              <span className="cell-label">Title</span>
            </div>
            <p className="title-text">{leftCopy.title || 'Not available'}</p>
            <TitleLengthBar length={(leftCopy.title || '').length} variant="original" />
            {leftIssues.length > 0 && (
              <div className="inline-issue-box">{leftIssues.join(' · ')}</div>
            )}
          </div>

          <div className="unified-cell unified-cell-right">
            <div className="cell-section-top">
              <span className="cell-label cell-label-ai">Optimized Title</span>
              <CopyButton text={optimized.title} />
            </div>
            <p className="title-text">{optimized.title}</p>
            <TitleLengthBar
              length={(optimized.title || '').length}
              compareToLength={(leftCopy.title || '').length}
              variant="optimized"
            />
          </div>
        </div>

        {/* Row 2: Bullet Points */}
        <div className="unified-row">
          <div className="unified-cell unified-cell-left">
            <div className="cell-section-top">
              <span className="cell-label">Bullet Points</span>
              <span className="cell-count">{(leftCopy.bullets || []).length} items</span>
            </div>
            {leftCopy.bullets && leftCopy.bullets.length > 0 ? (
              <ul className="bullet-list">
                {leftCopy.bullets.map((bullet, idx) => (
                  <li key={idx}>{bullet}</li>
                ))}
              </ul>
            ) : (
              <p className="muted-empty">No bullet points were present on the original page.</p>
            )}
          </div>

          <div className="unified-cell unified-cell-right">
            <div className="cell-section-top">
              <span className="cell-label cell-label-ai">Optimized Bullets</span>
              <div className="cell-top-right">
                <span className="cell-count">{(optimized.bullets || []).length} items</span>
                <CopyButton text={(optimized.bullets || []).join('\n• ')} />
              </div>
            </div>
            <ul className="bullet-list bullet-list-ai">
              {(optimized.bullets || []).map((bullet, idx) => (
                <li key={idx}>{bullet}</li>
              ))}
            </ul>
          </div>
        </div>

        {/* Row 3: Product Description */}
        <div className="unified-row">
          <div className="unified-cell unified-cell-left">
            <div className="cell-section-top">
              <span className="cell-label">Product Description</span>
            </div>
            {leftCopy.description ? (
              <p className="description-text">{leftCopy.description}</p>
            ) : (
              <p className="muted-empty">
                No product description was present on the original page.
              </p>
            )}
          </div>

          <div className="unified-cell unified-cell-right">
            <div className="cell-section-top">
              <span className="cell-label cell-label-ai">Optimized Description</span>
              <CopyButton text={optimized.description} />
            </div>
            <p className="description-text">{optimized.description}</p>
          </div>
        </div>

        {/* Footer Row: Suggested Keywords */}
        <div className="unified-keywords-footer">
          <div className="cell-section-top">
            <span className="cell-label cell-label-ai">Suggested Keywords</span>
            <CopyButton text={(optimized.suggestedKeywords || []).join(', ')} label="Copy all" />
          </div>
          <div className="keyword-list">
            {(optimized.suggestedKeywords || []).map((keyword, idx) => (
              <span key={idx} className="keyword-pill">
                <span className="keyword-hash" aria-hidden="true">#</span>
                {keyword}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export default ComparisonView;
