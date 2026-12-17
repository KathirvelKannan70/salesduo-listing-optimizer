const mysql = require('mysql2/promise');

// Shared MySQL connection pool used across route handlers and health checks
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'salesduo_optimizer',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4',
  // Treat DATETIME values consistently as UTC so timestamps never drift across servers
  timezone: 'Z',
  // Enable SSL when connecting to managed cloud MySQL providers (e.g. Aiven, TiDB, Railway)
  ...(process.env.DB_SSL === 'true' ? { ssl: { rejectUnauthorized: false } } : {}),
});

module.exports = pool;
