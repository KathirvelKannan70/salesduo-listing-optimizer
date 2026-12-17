import React, { useState } from 'react';

const ASIN_REGEX = /^[A-Z0-9]{10}$/;

function AsinForm({ onOptimize, onLookupHistory, isOptimizing, isLoadingHistory }) {
  const [asinInput, setAsinInput] = useState('');
  const [validationError, setValidationError] = useState('');

  const isBusy = isOptimizing || isLoadingHistory;

  // Validate ASIN format client-side before sending a network request
  function validateInput() {
    const normalized = asinInput.trim().toUpperCase();
    if (!normalized) {
      setValidationError('Please enter an Amazon ASIN.');
      return null;
    }
    if (!ASIN_REGEX.test(normalized)) {
      setValidationError(
        'ASIN must be exactly 10 alphanumeric characters (for example: B08N5WRWNW).'
      );
      return null;
    }
    setValidationError('');
    setAsinInput(normalized);
    return normalized;
  }

  function handleSubmit(event) {
    event.preventDefault();
    const validAsin = validateInput();
    if (validAsin) {
      onOptimize(validAsin);
    }
  }

  function handleHistoryClick() {
    // Empty input loads recent history across all previously searched products
    if (!asinInput.trim()) {
      setValidationError('');
      onLookupHistory('');
      return;
    }

    const validAsin = validateInput();
    if (validAsin) {
      onLookupHistory(validAsin);
    }
  }

  return (
    <section className="search-shell" aria-label="ASIN Input">
      <form onSubmit={handleSubmit} noValidate>
        <label htmlFor="asin-input" className="search-label">
          Amazon ASIN
        </label>

        <div className={`search-pill-bar ${validationError ? 'search-pill-error' : ''}`}>
          <span className="search-pill-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </span>

          <input
            id="asin-input"
            type="text"
            className="search-pill-input"
            value={asinInput}
            onChange={(e) => {
              setAsinInput(e.target.value.toUpperCase());
              if (validationError) setValidationError('');
            }}
            placeholder="B08N5WRWNW"
            maxLength={10}
            autoComplete="off"
            disabled={isBusy}
          />

          <div className="search-pill-actions">
            <button type="submit" className="btn btn-primary btn-pill" disabled={isBusy}>
              {isOptimizing ? (
                <>
                  <span className="spinner spinner-light" aria-hidden="true" />
                  <span>Optimizing...</span>
                </>
              ) : (
                <span>Optimize Listing</span>
              )}
            </button>

            <button
              type="button"
              className="btn btn-secondary btn-pill"
              onClick={handleHistoryClick}
              disabled={isBusy}
            >
              {isLoadingHistory ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  <span>Loading...</span>
                </>
              ) : (
                <span>View History</span>
              )}
            </button>
          </div>
        </div>

        {validationError ? (
          <p className="field-error" role="alert">
            {validationError}
          </p>
        ) : (
          <p className="search-helper">
            Enter a 10-character ASIN to optimize, or click <strong>View History</strong> to browse
            previously saved products.
          </p>
        )}
      </form>
    </section>
  );
}

export default AsinForm;
