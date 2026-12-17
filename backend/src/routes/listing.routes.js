const crypto = require('crypto');
const express = require('express');
const pool = require('../db/pool');
const { fetchAmazonListing, normalizeAndValidateAsin } = require('../services/amazonFetcher');
const { optimizeListing, scoreListingQuality } = require('../services/llmOptimizer');

const router = express.Router();

// Prevents duplicate concurrent runs (e.g. double-clicks or two tabs) for the same ASIN
const inFlightAsins = new Set();

// Lightweight sliding-window IP rate limiter for POST /api/optimize
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = Number(process.env.OPTIMIZE_RATE_LIMIT_MAX) || 15;
const rateBuckets = new Map();

function checkOptimizeRateLimit(req, res, next) {
  const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const timestamps = (rateBuckets.get(clientIp) || []).filter((ts) => now - ts < RATE_WINDOW_MS);

  if (timestamps.length >= RATE_MAX_REQUESTS) {
    const retryAfterSec = Math.ceil((RATE_WINDOW_MS - (now - timestamps[0])) / 1000);
    res.set('Retry-After', String(retryAfterSec));
    return res.status(429).json({
      error: `Too many optimization requests. Please wait ${retryAfterSec} seconds and try again.`,
    });
  }

  timestamps.push(now);
  rateBuckets.set(clientIp, timestamps);
  return next();
}

// mysql2 auto-parses JSON columns in most setups, but handling string fallback keeps reads safe
function parseJsonArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

// Formats a database row into the API response shape consumed by the React frontend
function formatRunRow(row) {
  const original = {
    title: row.original_title,
    bullets: parseJsonArray(row.original_bullets),
    description: row.original_description || '',
  };

  const optimized = {
    title: row.optimized_title,
    bullets: parseJsonArray(row.optimized_bullets),
    description: row.optimized_description,
    suggestedKeywords: parseJsonArray(row.suggested_keywords),
  };

  return {
    id: row.id,
    asin: row.asin,
    canonicalAsin: row.canonical_asin || null,
    imageUrl: row.image_url || null,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    original,
    optimized,
    quality: scoreListingQuality(original, optimized),
    metadata: {
      model: row.model_name || null,
      promptVersion: row.prompt_version || null,
      latencyMs: row.latency_ms ?? null,
      promptTokens: row.prompt_tokens ?? null,
      outputTokens: row.output_tokens ?? null,
    },
  };
}

// POST /api/optimize
// Accepts { asin, marketplace? }, fetches Amazon listing data, runs Gemini optimization, persists run
router.post('/optimize', checkOptimizeRateLimit, async (req, res, next) => {
  const requestId = crypto.randomUUID().slice(0, 8);
  const startTime = Date.now();
  let lockedAsin = null;

  try {
    const asin = normalizeAndValidateAsin(req.body?.asin);
    const domain = req.body?.marketplace || undefined;

    if (inFlightAsins.has(asin)) {
      return res.status(409).json({
        error: `An optimization for ASIN ${asin} is already in progress. Please wait for it to finish.`,
      });
    }

    inFlightAsins.add(asin);
    lockedAsin = asin;

    // 1. Fetch live product attributes from Amazon
    const original = await fetchAmazonListing(asin, { domain });

    // 2. Generate optimized title, bullets, description, and 3-5 keywords via Gemini
    const optimized = await optimizeListing(original);
    const meta = optimized.metadata || {};

    // 3. Persist both original and optimized snapshots plus run metadata for traceability
    const insertSql = `
      INSERT INTO listing_optimizations (
        asin,
        canonical_asin,
        image_url,
        original_title,
        original_bullets,
        original_description,
        optimized_title,
        optimized_bullets,
        optimized_description,
        suggested_keywords,
        model_name,
        prompt_version,
        latency_ms,
        prompt_tokens,
        output_tokens,
        created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())
    `;

    const [insertResult] = await pool.execute(insertSql, [
      asin,
      original.canonicalAsin,
      original.imageUrl,
      original.title,
      JSON.stringify(original.bullets),
      original.description,
      optimized.optimizedTitle,
      JSON.stringify(optimized.optimizedBullets),
      optimized.optimizedDescription,
      JSON.stringify(optimized.suggestedKeywords),
      meta.model || null,
      meta.promptVersion || null,
      meta.latencyMs ?? null,
      meta.promptTokens ?? null,
      meta.outputTokens ?? null,
    ]);

    // Read back the saved row so the returned createdAt timestamp matches MySQL exactly
    const [rows] = await pool.execute(
      'SELECT * FROM listing_optimizations WHERE id = ?',
      [insertResult.insertId]
    );

    const savedRun = formatRunRow(rows[0]);
    if (meta.descriptionTruncated) {
      savedRun.metadata.descriptionTruncated = true;
    }

    console.info(
      JSON.stringify({
        event: 'optimize_completed',
        requestId,
        asin,
        runId: savedRun.id,
        model: savedRun.metadata.model,
        promptVersion: savedRun.metadata.promptVersion,
        scoreDelta: savedRun.quality.scoreDelta,
        totalMs: Date.now() - startTime,
      })
    );

    return res.status(201).json(savedRun);
  } catch (err) {
    console.warn(
      JSON.stringify({
        event: 'optimize_failed',
        requestId,
        status: err.status || 500,
        reason: err.message,
        totalMs: Date.now() - startTime,
      })
    );
    return next(err);
  } finally {
    if (lockedAsin) {
      inFlightAsins.delete(lockedAsin);
    }
  }
});

// GET /api/history
// Returns recent stored optimization runs across all ASINs ordered from newest to oldest
router.get('/history', async (_req, res, next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT
        id,
        asin,
        canonical_asin,
        image_url,
        original_title,
        original_bullets,
        original_description,
        optimized_title,
        optimized_bullets,
        optimized_description,
        suggested_keywords,
        model_name,
        prompt_version,
        latency_ms,
        prompt_tokens,
        output_tokens,
        created_at
      FROM listing_optimizations
      ORDER BY created_at DESC, id DESC
      LIMIT 50`
    );

    const runs = rows.map(formatRunRow);
    res.json({
      asin: null,
      count: runs.length,
      runs,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/history/:asin
// Returns all stored optimization runs for the given ASIN ordered from newest to oldest
router.get('/history/:asin', async (req, res, next) => {
  try {
    const asin = normalizeAndValidateAsin(req.params.asin);

    const [rows] = await pool.execute(
      `SELECT
        id,
        asin,
        canonical_asin,
        image_url,
        original_title,
        original_bullets,
        original_description,
        optimized_title,
        optimized_bullets,
        optimized_description,
        suggested_keywords,
        model_name,
        prompt_version,
        latency_ms,
        prompt_tokens,
        output_tokens,
        created_at
      FROM listing_optimizations
      WHERE asin = ?
      ORDER BY created_at DESC, id DESC`,
      [asin]
    );

    const runs = rows.map(formatRunRow);
    res.json({
      asin,
      count: runs.length,
      runs,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
