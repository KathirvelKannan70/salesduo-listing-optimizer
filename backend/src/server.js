require('dotenv').config();

const express = require('express');
const cors = require('cors');
const pool = require('./db/pool');
const listingRoutes = require('./routes/listing.routes');

const app = express();
const PORT = Number(process.env.PORT) || 5000;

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
      return callback(new Error(`Origin ${origin} is not allowed by CORS`));
    },
  })
);

app.use(express.json());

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
    res.status(503).json({
      status: 'error',
      database: 'disconnected',
      error: err.message,
    });
  }
});

// Listing optimization and history routes
app.use('/api', listingRoutes);

// Catch-all for unknown routes
app.use((_req, res) => {
  res.status(404).json({ error: 'Endpoint not found.' });
});

// Centralized error handler so unhandled rejections never crash the server
app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  const message =
    status >= 500 && err.code === 'ECONNREFUSED'
      ? 'Could not connect to MySQL. Ensure the database service is running and credentials in .env are valid.'
      : err.message || 'Internal server error.';

  if (status >= 500) {
    console.error('[Server Error]', err);
  }

  res.status(status).json({ error: message });
});

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
