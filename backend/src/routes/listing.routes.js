const express = require('express');
const pool = require('../db/pool');
const { fetchAmazonListing, normalizeAndValidateAsin } = require('../services/amazonFetcher');
const { optimizeListing } = require('../services/llmOptimizer');

const router = express.Router();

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
  return {
    id: row.id,
    asin: row.asin,
    createdAt: row.created_at,
    original: {
      title: row.original_title,
      bullets: parseJsonArray(row.original_bullets),
      description: row.original_description || '',
    },
    optimized: {
      title: row.optimized_title,
      bullets: parseJsonArray(row.optimized_bullets),
      description: row.optimized_description,
      suggestedKeywords: parseJsonArray(row.suggested_keywords),
    },
  };
}

// POST /api/optimize
// Accepts { asin }, fetches Amazon listing data, runs Gemini optimization, persists run in MySQL
router.post('/optimize', async (req, res, next) => {
  try {
    const asin = normalizeAndValidateAsin(req.body?.asin);

    // 1. Fetch live product attributes from Amazon
    const original = await fetchAmazonListing(asin);

    // 2. Generate optimized title, bullets, description, and 3-5 keywords via Gemini
    const optimized = await optimizeListing(original);

    // 3. Persist both original and optimized snapshots for historical comparison
    const insertSql = `
      INSERT INTO listing_optimizations (
        asin,
        original_title,
        original_bullets,
        original_description,
        optimized_title,
        optimized_bullets,
        optimized_description,
        suggested_keywords
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const [insertResult] = await pool.execute(insertSql, [
      asin,
      original.title,
      JSON.stringify(original.bullets),
      original.description,
      optimized.optimizedTitle,
      JSON.stringify(optimized.optimizedBullets),
      optimized.optimizedDescription,
      JSON.stringify(optimized.suggestedKeywords),
    ]);

    // Read back the saved row so the returned created_at timestamp matches MySQL exactly
    const [rows] = await pool.execute(
      'SELECT * FROM listing_optimizations WHERE id = ?',
      [insertResult.insertId]
    );

    const savedRun = formatRunRow(rows[0]);
    res.status(201).json(savedRun);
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
        original_title,
        original_bullets,
        original_description,
        optimized_title,
        optimized_bullets,
        optimized_description,
        suggested_keywords,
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
