const axios = require('axios');
const cheerio = require('cheerio');

// Amazon ASINs are always 10 uppercase alphanumeric characters
const ASIN_REGEX = /^[A-Z0-9]{10}$/;
const REQUEST_TIMEOUT_MS = 12000;

// Helper to create an Error with an attached HTTP status code for the Express error handler
function createHttpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// Normalizes user input and validates ASIN format before making any network or DB calls
function normalizeAndValidateAsin(rawAsin) {
  if (typeof rawAsin !== 'string') {
    throw createHttpError(400, 'ASIN is required and must be a 10-character alphanumeric string.');
  }

  const asin = rawAsin.trim().toUpperCase();
  if (!ASIN_REGEX.test(asin)) {
    throw createHttpError(
      400,
      `Invalid ASIN "${asin || rawAsin}". Expected 10 alphanumeric characters (e.g. B08N5WRWNW).`
    );
  }

  return asin;
}

// Cleans extra whitespace and line breaks left behind by Amazon's HTML templates
function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

// Detects common Amazon bot-check or CAPTCHA challenge pages
function isBlockedOrCaptchaPage(html, $) {
  const pageTitle = cleanText($('title').text()).toLowerCase();
  const bodySnippet = html.slice(0, 15000).toLowerCase();

  return (
    pageTitle.includes('robot check') ||
    pageTitle.includes('sorry! something went wrong') ||
    bodySnippet.includes('errors/validatecaptcha') ||
    bodySnippet.includes('type the characters you see') ||
    bodySnippet.includes('enter the characters you see below') ||
    bodySnippet.includes('click the button below to continue shopping') ||
    bodySnippet.includes('api-services-support@amazon.com')
  );
}

// Extracts title, bullet points, and description with fallback selectors for layout variations
function parseListingHtml(html) {
  const $ = cheerio.load(html);

  const title = cleanText(
    $('#productTitle').text() ||
      $('h1#title').text() ||
      $('#ebooksProductTitle').text()
  );

  // Pull bullet points from the main feature-bullets block and filter out fit-checker boilerplate
  const rawBullets = $('#feature-bullets ul li span.a-list-item')
    .map((_, el) => cleanText($(el).text()))
    .get();

  const fallbackBullets =
    rawBullets.length > 0
      ? rawBullets
      : $('#featurebullets_feature_div li span.a-list-item')
          .map((_, el) => cleanText($(el).text()))
          .get();

  const seenBullets = new Set();
  const bullets = fallbackBullets.filter((text) => {
    const lower = text.toLowerCase();
    if (!text) return false;
    if (lower.includes('make sure this fits')) return false;
    if (lower === 'see more product details') return false;
    if (seenBullets.has(lower)) return false;
    seenBullets.add(lower);
    return true;
  });

  // Try standard productDescription first, then fall back to book description or A+ content paragraphs
  let description = cleanText(
    $('#productDescription p')
      .map((_, el) => $(el).text())
      .get()
      .join(' ') || $('#productDescription').text()
  );

  if (!description) {
    description = cleanText($('#bookDescription_feature_div').text());
  }

  if (!description) {
    description = cleanText(
      $('#aplus p')
        .map((_, el) => $(el).text())
        .get()
        .slice(0, 4)
        .join(' ')
    );
  }

  return { title, bullets, description };
}

// Fetches the live Amazon product page for an ASIN and returns parsed listing attributes
async function fetchAmazonListing(rawAsin) {
  const asin = normalizeAndValidateAsin(rawAsin);
  const domain = (process.env.AMAZON_DOMAIN || 'www.amazon.com').replace(/^https?:\/\//, '').replace(/\/$/, '');
  const url = `https://${domain}/dp/${asin}`;

  let response;
  try {
    response = await axios.get(url, {
      timeout: REQUEST_TIMEOUT_MS,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        'Upgrade-Insecure-Requests': '1',
        'Cache-Control': 'no-cache',
      },
      // Handle non-2xx statuses explicitly below instead of letting Axios throw generic errors
      validateStatus: () => true,
    });
  } catch (err) {
    if (err.code === 'ECONNABORTED') {
      throw createHttpError(504, `Timed out while fetching ASIN ${asin} from Amazon.`);
    }
    throw createHttpError(
      502,
      `Could not reach Amazon to fetch ASIN ${asin}. Please check network connectivity and try again.`
    );
  }

  if (response.status === 404) {
    throw createHttpError(404, `No Amazon product page found for ASIN ${asin}.`);
  }

  if (response.status === 429 || response.status === 503) {
    throw createHttpError(
      503,
      `Amazon throttled or blocked the request for ASIN ${asin} (HTTP ${response.status}). Please retry shortly.`
    );
  }

  if (response.status >= 400) {
    throw createHttpError(
      502,
      `Amazon returned an unexpected status (HTTP ${response.status}) for ASIN ${asin}.`
    );
  }

  const html = typeof response.data === 'string' ? response.data : '';
  if (!html) {
    throw createHttpError(502, `Amazon returned an empty response for ASIN ${asin}.`);
  }

  const $ = cheerio.load(html);
  if (isBlockedOrCaptchaPage(html, $)) {
    throw createHttpError(
      503,
      `Amazon served a CAPTCHA / robot check for ASIN ${asin}. Wait a moment and try again.`
    );
  }

  const parsed = parseListingHtml(html);

  // Title is the minimum required anchor; empty bullets or description are tolerated gracefully
  if (!parsed.title) {
    throw createHttpError(
      422,
      `Unable to extract product title for ASIN ${asin}. The page layout may have changed or the ASIN may be unavailable.`
    );
  }

  return {
    asin,
    title: parsed.title,
    bullets: parsed.bullets,
    description: parsed.description,
  };
}

module.exports = {
  ASIN_REGEX,
  normalizeAndValidateAsin,
  parseListingHtml,
  fetchAmazonListing,
};
