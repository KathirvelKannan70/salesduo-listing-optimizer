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
    const validAsin = validateInput();
    if (validAsin) {
      onLookupHistory(validAsin);
    }
  }

  return (
    <section className="card form-card" aria-label="ASIN Input">
      <form onSubmit={handleSubmit} noValidate>
        <div className="form-header">
          <label htmlFor="asin-input" className="form-label">
            Amazon ASIN
          </label>
          <span className="form-hint">10-character product ID from amazon.com/dp/ASIN</span>
        </div>

        <div className="form-row">
          <input
            id="asin-input"
            type="text"
            className={`asin-input ${validationError ? 'input-error' : ''}`}
            value={asinInput}
            onChange={(e) => {
              setAsinInput(e.target.value.toUpperCase());
              if (validationError) setValidationError('');
            }}
            placeholder="e.g. B08N5WRWNW"
            maxLength={10}
            autoComplete="off"
            disabled={isBusy}
          />

          <div className="form-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isBusy}
            >
              {isOptimizing ? 'Optimizing...' : 'Optimize Listing'}
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleHistoryClick}
              disabled={isBusy}
            >
              {isLoadingHistory ? 'Loading...' : 'View History'}
            </button>
          </div>
        </div>

        {validationError && (
          <p className="field-error" role="alert">
            {validationError}
          </p>
        )}
      </form>
    </section>
  );
}

export default AsinForm;
