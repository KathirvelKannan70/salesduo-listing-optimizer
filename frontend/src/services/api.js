const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api'
).replace(/\/$/, '');

// Shared response parser that surfaces backend error messages cleanly
async function handleResponse(response) {
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message =
      (payload && payload.error) ||
      `Request failed with status ${response.status}.`;
    throw new Error(message);
  }

  return payload;
}

// Checks backend and MySQL connectivity via GET /api/health
export async function checkApiHealth() {
  try {
    const response = await fetch(`${API_BASE_URL}/health`);
    if (!response.ok) return { online: false };
    const data = await response.json();
    return { online: data?.status === 'ok' };
  } catch {
    return { online: false };
  }
}

// Triggers a fresh Amazon scrape + Gemini optimization run and stores it in MySQL
export async function optimizeListingByAsin(asin) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}/optimize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ asin }),
    });
  } catch {
    throw new Error(
      'Unable to reach the backend API. Make sure the server is running.'
    );
  }

  return handleResponse(response);
}

// Loads saved optimization runs for a specific ASIN, or all recent runs when ASIN is omitted
export async function fetchAsinHistory(asin = '') {
  const endpoint = asin
    ? `${API_BASE_URL}/history/${encodeURIComponent(asin)}`
    : `${API_BASE_URL}/history`;

  let response;
  try {
    response = await fetch(endpoint);
  } catch {
    throw new Error(
      'Unable to reach the backend API. Make sure the server is running.'
    );
  }

  return handleResponse(response);
}
