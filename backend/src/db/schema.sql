-- Schema for SalesDuo AI Amazon Listing Optimizer
-- Run this file against your MySQL instance before starting the backend server.

CREATE DATABASE IF NOT EXISTS salesduo_optimizer
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE salesduo_optimizer;

-- Stores every optimization run so we can reconstruct both the fetched listing,
-- the AI-generated output, and the model/prompt metadata at any point in time.
CREATE TABLE IF NOT EXISTS listing_optimizations (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  asin VARCHAR(10) NOT NULL,
  canonical_asin VARCHAR(10) NULL,
  image_url VARCHAR(1024) NULL,
  original_title TEXT NOT NULL,
  original_bullets JSON NOT NULL,
  original_description MEDIUMTEXT NULL,
  optimized_title TEXT NOT NULL,
  optimized_bullets JSON NOT NULL,
  optimized_description MEDIUMTEXT NOT NULL,
  suggested_keywords JSON NOT NULL,
  model_name VARCHAR(64) NULL,
  prompt_version VARCHAR(16) NULL,
  latency_ms INT UNSIGNED NULL,
  prompt_tokens INT UNSIGNED NULL,
  output_tokens INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  -- Composite index keeps per-ASIN history lookups ordered by timestamp fast
  INDEX idx_listing_optimizations_asin_created (asin, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
