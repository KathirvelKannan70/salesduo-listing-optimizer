-- Schema for SalesDuo AI Amazon Listing Optimizer
-- Run this file against your MySQL instance before starting the backend server.

CREATE DATABASE IF NOT EXISTS salesduo_optimizer
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE salesduo_optimizer;

-- Stores every optimization run so we can reconstruct both the fetched listing
-- and the AI-generated output at any point in time for a given ASIN.
CREATE TABLE IF NOT EXISTS listing_optimizations (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  asin VARCHAR(10) NOT NULL,
  original_title TEXT NOT NULL,
  original_bullets JSON NOT NULL,
  original_description TEXT NULL,
  optimized_title TEXT NOT NULL,
  optimized_bullets JSON NOT NULL,
  optimized_description TEXT NOT NULL,
  suggested_keywords JSON NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  -- Composite index keeps per-ASIN history lookups ordered by timestamp fast
  INDEX idx_listing_optimizations_asin_created (asin, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
