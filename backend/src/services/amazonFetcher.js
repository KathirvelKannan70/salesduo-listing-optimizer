const axios = require('axios');
const cheerio = require('cheerio');

// Amazon ASINs (and ISBN-10 book ASINs) are 10 uppercase alphanumeric characters
const ASIN_REGEX = /^[A-Z0-9]{10}$/;
const REQUEST_TIMEOUT_MS = 12000;
const SCRAPER_API_TIMEOUT_MS = 25000;
const MAX_DIRECT_RETRIES = 1;

// Allowlist prevents arbitrary host SSRF if marketplace is passed via config or request
const ALLOWED_DOMAINS = new Set([
  'www.amazon.com',
  'www.amazon.in',
  'www.amazon.co.uk',
  'www.amazon.de',
  'www.amazon.ca',
]);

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

// Resolves and validates the Amazon storefront domain against the allowlist
function resolveAmazonDomain(requestedDomain) {
  const raw = requestedDomain || process.env.AMAZON_DOMAIN || 'www.amazon.com';
  const cleaned = raw.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const normalized = cleaned.startsWith('www.') ? cleaned : `www.${cleaned}`;

  if (!ALLOWED_DOMAINS.has(normalized)) {
    throw createHttpError(
      400,
      `Unsupported Amazon marketplace "${raw}". Supported domains: ${Array.from(ALLOWED_DOMAINS).join(', ')}.`
    );
  }

  return normalized;
}

// Cleans extra whitespace and line breaks left behind by Amazon's HTML templates
function cleanText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

// Detects common Amazon bot-check, CAPTCHA, or soft-block interstitial pages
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

// Extracts canonical ASIN from Amazon's canonical link tag when a variation redirects
function extractCanonicalAsin($) {
  const canonicalHref = $('link[rel="canonical"]').attr('href') || '';
  const match = canonicalHref.match(/\/dp\/([A-Z0-9]{10})(?:[/?#]|$)/i);
  return match ? match[1].toUpperCase() : null;
}

// Extracts the primary Amazon product image URL with fallbacks for standard and book pages
function extractProductImageUrl($) {
  const candidates = [];

  const landingImg = $('#landingImage');
  if (landingImg.length) {
    candidates.push(landingImg.attr('data-old-hires'));
    const dynamicAttr = landingImg.attr('data-a-dynamic-image');
    if (dynamicAttr) {
      try {
        const urls = Object.keys(JSON.parse(dynamicAttr));
        if (urls.length > 0) candidates.push(urls[0]);
      } catch {
        // Ignore malformed dynamic-image JSON
      }
    }
    candidates.push(landingImg.attr('src'));
  }

  // Book and alternate layout fallbacks
  candidates.push(
    $('#imgBlkFront').attr('src'),
    $('#ebooksImgBlkFront').attr('src'),
    $('#main-image-container img').first().attr('src'),
    $('meta[property="og:image"]').attr('content')
  );

  for (const rawUrl of candidates) {
    if (typeof rawUrl !== 'string') continue;
    const trimmed = rawUrl.trim();
    if (/^https?:\/\//i.test(trimmed) && trimmed.length <= 1000) {
      return trimmed;
    }
  }

  return null;
}

// Extracts title, bullet points, description, image, and field-source metadata with fallback selectors
function parseListingHtml(html) {
  const $ = cheerio.load(html);

  let title = cleanText($('#productTitle').text());
  let titleSource = title ? '#productTitle' : null;

  if (!title) {
    title = cleanText($('h1#title').text());
    if (title) titleSource = 'h1#title';
  }
  if (!title) {
    title = cleanText($('#ebooksProductTitle').text());
    if (title) titleSource = '#ebooksProductTitle';
  }

  // Pull bullet points from the main feature-bullets block and filter out fit-checker boilerplate
  let bulletsSource = '#feature-bullets';
  let rawBullets = $('#feature-bullets ul li span.a-list-item')
    .map((_, el) => cleanText($(el).text()))
    .get();

  if (rawBullets.length === 0) {
    rawBullets = $('#featurebullets_feature_div li span.a-list-item')
      .map((_, el) => cleanText($(el).text()))
      .get();
    bulletsSource = rawBullets.length > 0 ? '#featurebullets_feature_div' : null;
  }

  const seenBullets = new Set();
  const bullets = rawBullets.filter((text) => {
    const lower = text.toLowerCase();
    if (!text) return false;
    if (lower.includes('make sure this fits')) return false;
    if (lower === 'see more product details') return false;
    if (seenBullets.has(lower)) return false;
    seenBullets.add(lower);
    return true;
  });

  if (bullets.length === 0) {
    bulletsSource = null;
  }

  // Try standard productDescription first, then book description (ISBN-10), then A+ paragraphs
  let description = cleanText(
    $('#productDescription p')
      .map((_, el) => $(el).text())
      .get()
      .join(' ') || $('#productDescription').text()
  );
  let descriptionSource = description ? '#productDescription' : null;

  if (!description) {
    // Books often store the full synopsis inside #bookDescription_feature_div (or a noscript block)
    description = cleanText(
      $('#bookDescription_feature_div noscript').text() ||
        $('#bookDescription_feature_div span').text() ||
        $('#bookDescription_feature_div').text()
    );
    if (description) descriptionSource = '#bookDescription_feature_div';
  }

  if (!description) {
    description = cleanText(
      $('#aplus p')
        .map((_, el) => $(el).text())
        .get()
        .slice(0, 5)
        .join(' ')
    );
    if (description) descriptionSource = '#aplus';
  }

  const availabilityText = cleanText($('#availability').text()).toLowerCase();
  const isUnavailable =
    availabilityText.includes('currently unavailable') ||
    availabilityText.includes('we don\'t know when or if this item will be back in stock');

  return {
    title,
    bullets,
    description,
    imageUrl: extractProductImageUrl($),
    canonicalAsin: extractCanonicalAsin($),
    isUnavailable,
    fieldSources: {
      title: titleSource,
      bullets: bulletsSource,
      description: descriptionSource,
    },
  };
}

// Fetches the live Amazon product page for an ASIN and returns parsed listing attributes
async function fetchAmazonListing(rawAsin, options = {}) {
  const asin = normalizeAndValidateAsin(rawAsin);
  const domain = resolveAmazonDomain(options.domain);
  const targetUrl = `https://${domain}/dp/${asin}`;
  const scraperApiKey = (process.env.SCRAPER_API_KEY || '').trim();

  let response;
  try {
    if (scraperApiKey) {
      // Optional Scraping API gateway for cloud deployments where datacenter IPs get HTTP 503-throttled
      response = await axios.get('https://api.scraperapi.com/', {
        params: {
          api_key: scraperApiKey,
          url: targetUrl,
          country_code: domain.endsWith('.in') ? 'in' : 'us',
        },
        timeout: SCRAPER_API_TIMEOUT_MS,
        validateStatus: () => true,
      });
    } else {
      const acceptLanguage = domain.endsWith('.in')
        ? 'en-IN,en-US;q=0.9,en;q=0.8'
        : 'en-US,en;q=0.9';

      for (let attempt = 0; attempt <= MAX_DIRECT_RETRIES; attempt += 1) {
        response = await axios.get(targetUrl, {
          timeout: REQUEST_TIMEOUT_MS,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept:
              'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
            'Accept-Language': acceptLanguage,
            'Accept-Encoding': 'gzip, deflate, br',
            'Upgrade-Insecure-Requests': '1',
            'Sec-Fetch-Dest': 'document',
            'Sec-Fetch-Mode': 'navigate',
            'Sec-Fetch-Site': 'none',
            'Sec-Fetch-User': '?1',
            'Cache-Control': 'no-cache',
          },
          // Handle non-2xx statuses explicitly below instead of letting Axios throw generic errors
          validateStatus: () => true,
        });

        // One polite retry if Amazon returns a transient 503 on the first request
        if (response.status === 503 && attempt < MAX_DIRECT_RETRIES) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
          continue;
        }
        break;
      }
    }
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
    throw createHttpError(404, `No Amazon product page found for ASIN ${asin} on ${domain}.`);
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
      `Unable to extract product title for ASIN ${asin}. The page may be discontinued, soft-blocked, or use an unsupported layout.`
    );
  }

  // Guard against unavailable placeholder pages that have a title shell but zero usable detail
  if (parsed.isUnavailable && parsed.bullets.length === 0 && !parsed.description) {
    throw createHttpError(
      422,
      `ASIN ${asin} appears discontinued or unavailable with no product bullets or description to optimize.`
    );
  }

  return {
    asin,
    canonicalAsin: parsed.canonicalAsin && parsed.canonicalAsin !== asin ? parsed.canonicalAsin : null,
    imageUrl: parsed.imageUrl,
    title: parsed.title,
    bullets: parsed.bullets,
    description: parsed.description,
    isUnavailable: parsed.isUnavailable,
    fieldSources: parsed.fieldSources,
  };
}

module.exports = {
  ASIN_REGEX,
  ALLOWED_DOMAINS,
  normalizeAndValidateAsin,
  resolveAmazonDomain,
  isBlockedOrCaptchaPage,
  parseListingHtml,
  fetchAmazonListing,
};
