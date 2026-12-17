# Full-Stack AI Amazon Listing Optimizer

**Live Application:** https://frontend-chi-teal-81.vercel.app  
**Backend Health Check:** https://salesduo-listing-optimizer.onrender.com/api/health

A full-stack web application that accepts an Amazon Standard Identification Number (ASIN), fetches the live product listing details from Amazon, generates Amazon-compliant optimized copy and 3–5 keyword suggestions using the Google Gemini API, stores every optimization run in MySQL, and renders Original vs. AI-Optimized results side-by-side with quality scoring and historical run comparison in React.

---

## System Architecture

![System Architecture Diagram](docs/screenshots/architecture.png)

---

## Application Screenshots

### Home & ASIN Search
![Home Screen](docs/screenshots/home.jpg)

### Side-by-Side Original vs. AI-Optimized Comparison
![Side-by-Side Comparison](docs/screenshots/comparison.jpg)

### Run-to-Run Historical Comparison
![Run-to-Run Comparison](docs/screenshots/run-compare.jpg)

### Saved Optimization History Across Products
![Optimization History](docs/screenshots/history.jpg)

---

## Tech Stack

- **Backend:** Node.js, Express.js, Axios, Cheerio, `@google/genai`, `mysql2`
- **Frontend:** React 18 (Vite)
- **Database:** MySQL 8+ (local MySQL for development, Aiven MySQL in production)
- **LLM Provider:** Google Gemini API (`gemini-3.5-flash-lite` by default, configurable via environment variables)
- **Hosting:** Vercel (Frontend), Render (Backend), Aiven (Cloud MySQL)

---

## Project Structure

```text
salesduo-listing-optimizer/
├── backend/
│   ├── src/
│   │   ├── routes/
│   │   │   └── listing.routes.js   # POST /api/optimize, GET /api/history, GET /api/history/:asin
│   │   ├── services/
│   │   │   ├── amazonFetcher.js    # ASIN validation, Amazon fetch & Cheerio HTML parser
│   │   │   └── llmOptimizer.js     # Gemini integration, strict JSON validator & quality scorer
│   │   ├── db/
│   │   │   ├── schema.sql          # MySQL database & table definitions
│   │   │   └── pool.js             # UTC-configured MySQL connection pool
│   │   └── server.js               # Express entry point, CORS & GET /api/health
│   ├── tests/
│   │   └── optimizer.test.js       # Unit tests for parser, validator, scorer & mocked Gemini flows
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── AsinForm.jsx        # ASIN input, client-side validation & action buttons
│   │   │   ├── ComparisonView.jsx  # Side-by-side Original vs. Optimized + score rings + run diff
│   │   │   └── HistoryPanel.jsx    # Compact ASIN history cards & sticky sidebar timeline
│   │   ├── services/
│   │   │   └── api.js              # Frontend HTTP API client
│   │   └── App.jsx
│   ├── .env.example
│   └── package.json
└── README.md
```

---

## Local Setup Steps

### Prerequisites

- **Node.js** v18+ (developed and verified on Node v22)
- **MySQL** 8.0+
- **Google Gemini API Key** from [Google AI Studio](https://aistudio.google.com/apikey)

### 1. MySQL Database Setup

Start your local MySQL server and run [`backend/src/db/schema.sql`](backend/src/db/schema.sql):

```bash
mysql -u root -p < backend/src/db/schema.sql
```

*(On Windows PowerShell: `Get-Content backend\src\db\schema.sql | mysql -u root -p`, or open `schema.sql` in MySQL Workbench and execute it.)*

This creates the `salesduo_optimizer` database (`utf8mb4`) and the `listing_optimizations` table:

| Column | Type | Purpose |
| --- | --- | --- |
| `id` | `INT UNSIGNED PK` | Auto-increment run ID |
| `asin` | `VARCHAR(10)` | Requested 10-character Amazon ASIN (or ISBN-10) |
| `canonical_asin` | `VARCHAR(10) NULL` | Canonical ASIN when a child variation redirects |
| `image_url` | `VARCHAR(1024) NULL` | Primary product thumbnail URL extracted from Amazon |
| `original_title` | `TEXT` | Fetched product title |
| `original_bullets` | `JSON` | Fetched bullet points array |
| `original_description` | `MEDIUMTEXT NULL` | Fetched description / A+ fallback (nullable for listings without one) |
| `optimized_title` | `TEXT` | AI-generated compliant title (`<= 200` chars) |
| `optimized_bullets` | `JSON` | AI-generated bullet points (`3–5` items) |
| `optimized_description` | `MEDIUMTEXT` | AI-generated compliant product description |
| `suggested_keywords` | `JSON` | `3–5` unique new search keyword suggestions |
| `model_name`, `prompt_version` | `VARCHAR` | Model and prompt version used for run traceability |
| `latency_ms`, `prompt_tokens`, `output_tokens` | `INT UNSIGNED` | LLM latency and token telemetry |
| `created_at` | `DATETIME` | UTC timestamp (`UTC_TIMESTAMP()`) |

A composite index `idx_listing_optimizations_asin_created (asin, created_at)` ensures fast per-ASIN chronological lookups.

### 2. Configure and Run the Backend

```bash
cd backend
cp .env.example .env
```

Update `backend/.env` with your local credentials:

```env
PORT=5000
CORS_ORIGIN=http://localhost:5173
OPTIMIZE_RATE_LIMIT_MAX=15

DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=salesduo_optimizer
DB_SSL=false

GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.5-flash-lite

AMAZON_DOMAIN=www.amazon.com
SCRAPER_API_KEY=
```

Install packages, run unit tests, and start the backend:

```bash
npm install
npm test
npm run dev
```

Confirm backend and database health at `http://localhost:5000/api/health`:

```json
{
  "status": "ok",
  "database": "connected",
  "timestamp": "2026-12-17T12:00:00.000Z"
}
```

### 3. Configure and Run the Frontend

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Verifies Express server and MySQL pool connectivity (`SELECT 1`). |
| `POST` | `/api/optimize` | Accepts `{ "asin": "B09G9BL5CP" }`, fetches the live Amazon product page, generates AI-optimized copy via Gemini, saves the run + metadata to MySQL, and returns original copy, optimized copy, quality scores, and metadata. |
| `GET` | `/api/history` | Returns up to 50 recent saved optimization runs across all searched ASINs (newest first). |
| `GET` | `/api/history/:asin` | Returns all stored optimization runs for a specific ASIN ordered newest to oldest. |

---

## ASIN Fetching Strategy (`backend/src/services/amazonFetcher.js`)

1. **Upfront Validation & Domain Allowlist:** ASINs (including ISBN-10 book IDs) are normalized and validated against `/^[A-Z0-9]{10}$/` before making any network or database call. Storefront domains are restricted to an explicit allowlist (`amazon.com`, `amazon.in`, `amazon.co.uk`, `amazon.de`, `amazon.ca`) to prevent SSRF.
2. **Fallback CSS Selectors:** Amazon product pages vary across categories. Cheerio checks primary selectors and falls back gracefully:
   - **Title:** `#productTitle` → `h1#title` → `#ebooksProductTitle`
   - **Bullets:** `#feature-bullets ul li span.a-list-item` → `#featurebullets_feature_div li span.a-list-item` (filtering boilerplate such as `"Make sure this fits"` and deduplicating items)
   - **Description:** `#productDescription p` → `#productDescription` → `#bookDescription_feature_div` → `#aplus p`
   - **Product Image:** `#landingImage` (`data-old-hires` / `data-a-dynamic-image` / `src`) → `#imgBlkFront` / `#ebooksImgBlkFront` → `og:image`
   - **Canonical ASIN:** Extracted from `<link rel="canonical">` when a child variation redirects to a parent listing.
3. **Graceful Failure Handling:** Missing descriptions or bullet sections do not crash the pipeline—only a missing title or unavailable empty shell fails cleanly (`422`). HTTP `404` maps to product-not-found, `429`/`503` or detected CAPTCHA / `"continue shopping"` soft-blocks map to `503`, and timeouts map to `504`.
4. **Cloud Proxy Fallback (`SCRAPER_API_KEY`):** Local runs use direct Axios requests with standard browser headers and one polite retry on transient `503`. When `SCRAPER_API_KEY` is configured (e.g., on Render), requests route through ScraperAPI to avoid datacenter IP throttling.

---

## Prompt Engineering & Grounding (`backend/src/services/llmOptimizer.js`)

- **Prompt-Injection Defense:** Optimization rules and the strict JSON schema live in Gemini's `systemInstruction`, while scraped Amazon fields are serialized separately as JSON inside `<product_data>` tags and explicitly marked as untrusted data, never instructions. Overly long descriptions are safely truncated at 4,000 characters.
- **Fact Grounding & Policy Compliance:** The model is instructed to rely strictly on the fetched ASIN context (no invented specs, warranties, or certifications), match the listing's source language, derive a concise description from the title and bullets when the original description is missing, and avoid Amazon-prohibited phrases (`"Best Seller"`, `"#1"`, `"Free Shipping"`, `"Buy Now"`, ALL-CAPS spam, or competitor brand names).
- **Strict Structured Output & Validation:** Requests enforce `responseMimeType: "application/json"` with `temperature: 0.4` and automatic retry with backoff on transient `429`/`503` responses. Before parsing JSON, the service inspects Gemini's `finishReason` (`SAFETY`, `MAX_TOKENS`, etc.) so blocked or truncated generations surface clear errors. `validateOptimizedOutput` strictly enforces:
  - Non-empty `optimizedTitle` (`<= 200` characters)
  - `3–5` non-empty `optimizedBullets`
  - Non-empty `optimizedDescription`
  - `3–5` deduplicated `suggestedKeywords`
- **Deterministic Quality & Compliance Scoring:** Every run computes transparent Original vs. Optimized scores (`0–100`) across title length limits, bullet count, description completeness, keyword novelty, and banned-phrase policy compliance so reviewers can quantify improvements and compare deltas across runs.

---

## Key Design Trade-offs

| Decision | Choice Made | Trade-off & Rationale |
| --- | --- | --- |
| **Scraping transport** | Direct Axios + Cheerio locally; optional `SCRAPER_API_KEY` in cloud | Avoids running a heavy headless browser (Puppeteer/Playwright) on free hosting tiers while reliably overcoming AWS/Render datacenter IP `503` throttling in production. |
| **Database modeling** | Full snapshot-per-run in `listing_optimizations` with `JSON` columns | Amazon listings change over time; storing both `original_*` and `optimized_*` fields per row guarantees exact historical reconstruction without extra join tables. |
| **Column sizing & timezones** | `MEDIUMTEXT` for descriptions & UTC `DATETIME` (`UTC_TIMESTAMP()`) | Avoids `TEXT`'s 64 KB cap on long A+ pages, avoids `TIMESTAMP`'s 2038 limit, and ensures consistent UTC→local browser conversion across Windows local MySQL (IST) and cloud MySQL (UTC). |
| **Concurrency & abuse guards** | In-memory per-ASIN lock (`409`) & IP sliding-window rate limit (`429`) | Zero external infrastructure (no Redis required) for a single-instance deployment while protecting Gemini quota from double-clicks or public abuse. |
| **Quality scoring** | Deterministic rule-based heuristics | Instant, reproducible, zero extra LLM latency/cost, and transparently verifiable against Amazon's title length and banned-phrase policies. |

---

## Testing

Backend unit tests use Node.js's built-in `node:test` runner (zero extra test dependencies) and cover ASIN/ISBN-10 validation, marketplace allowlist checks, HTML fixtures (standard, book, A+, image extraction, canonical ASIN, CAPTCHA/soft-block), strict JSON constraint validation, compliance scoring, and mocked Gemini `STOP`/`SAFETY`/`MAX_TOKENS` responses:

```bash
cd backend
npm test
```
