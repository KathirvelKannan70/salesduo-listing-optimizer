require('dotenv').config();

const express = require('express');
const cors = require('cors');
const pool = require('./db/pool');
const listingRoutes = require('./routes/listing.routes');

const app = express();
const PORT = Number(process.env.PORT) || 5000;

// Needed when hosted behind Render/reverse proxies so req.ip reflects the real client IP
app.set('trust proxy', 1);

// Allow requests from the configured React frontend origin (supports comma-separated list)
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow server-to-server tools (curl, Postman) that send no Origin header
      if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      const err = new Error(`Origin ${origin} is not allowed by CORS.`);
      err.status = 403;
      return callback(err);
    },
  })
);

app.use(express.json({ limit: '100kb' }));

// GET /api/health — confirms Express server and MySQL connectivity
app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({
      status: 'ok',
      database: 'connected',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[Health Check Failed]', err.message);
    res.status(503).json({
      status: 'error',
      database: 'disconnected',
      error: 'Database connection unavailable.',
    });
  }
});

// Listing optimization and history routes
app.use('/api', listingRoutes);

// Catch-all for unknown routes
app.use((_req, res) => {
  res.status(404).json({ error: 'Endpoint not found.' });
});

// Centralized error handler so unhandled errors never crash the server or leak internals
app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  let message;

  if (status >= 500) {
    console.error('[Server Error]', err);
    message =
      err.code === 'ECONNREFUSED'
        ? 'Could not connect to MySQL. Ensure the database service is running and credentials are valid.'
        : err.status
          ? err.message
          : 'Internal server error.';
  } else {
    message = err.message || 'Request could not be processed.';
  }

  res.status(status).json({ error: message });
});

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
