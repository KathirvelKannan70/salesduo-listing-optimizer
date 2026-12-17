const test = require('node:test');
const assert = require('node:assert/strict');
const cheerio = require('cheerio');

const {
  normalizeAndValidateAsin,
  resolveAmazonDomain,
  isBlockedOrCaptchaPage,
  parseListingHtml,
} = require('../src/services/amazonFetcher');

const {
  validateOptimizedOutput,
  scoreListingQuality,
  optimizeListing,
} = require('../src/services/llmOptimizer');

test('normalizeAndValidateAsin accepts standard ASINs and ISBN-10 book ASINs', () => {
  assert.equal(normalizeAndValidateAsin(' b08n5wrwnw '), 'B08N5WRWNW');
  assert.equal(normalizeAndValidateAsin('0132350882'), '0132350882');
  assert.throws(() => normalizeAndValidateAsin('SHORT'), /Invalid ASIN/);
  assert.throws(() => normalizeAndValidateAsin('B08N5WRWN!'), /Invalid ASIN/);
  assert.throws(() => normalizeAndValidateAsin(null), /ASIN is required/);
});

test('resolveAmazonDomain enforces marketplace allowlist', () => {
  assert.equal(resolveAmazonDomain('amazon.in'), 'www.amazon.in');
  assert.equal(resolveAmazonDomain('https://www.amazon.co.uk/'), 'www.amazon.co.uk');
  assert.throws(() => resolveAmazonDomain('evil.example.com'), /Unsupported Amazon marketplace/);
});

test('parseListingHtml extracts standard product fields, filters boilerplate, and detects canonical ASIN', () => {
  const html = `
    <html>
      <head>
        <link rel="canonical" href="https://www.amazon.com/Some-Product/dp/B09PARENT1" />
      </head>
      <body>
        <img id="landingImage" data-old-hires="https://m.media-amazon.com/images/I/test-bottle.jpg" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" />
        <span id="productTitle">  Insulated Water Bottle 32oz  </span>
        <div id="feature-bullets">
          <ul>
            <li><span class="a-list-item">Make sure this fits by entering your model number.</span></li>
            <li><span class="a-list-item">Double-wall vacuum insulation keeps drinks cold 24h</span></li>
            <li><span class="a-list-item">Leakproof BPA-free lid</span></li>
            <li><span class="a-list-item">Leakproof BPA-free lid</span></li>
          </ul>
        </div>
        <div id="productDescription"><p>Durable stainless steel bottle for everyday travel.</p></div>
      </body>
    </html>
  `;

  const parsed = parseListingHtml(html);
  assert.equal(parsed.title, 'Insulated Water Bottle 32oz');
  assert.deepEqual(parsed.bullets, [
    'Double-wall vacuum insulation keeps drinks cold 24h',
    'Leakproof BPA-free lid',
  ]);
  assert.equal(parsed.description, 'Durable stainless steel bottle for everyday travel.');
  assert.equal(parsed.canonicalAsin, 'B09PARENT1');
  assert.equal(parsed.imageUrl, 'https://m.media-amazon.com/images/I/test-bottle.jpg');
  assert.equal(parsed.fieldSources.title, '#productTitle');
  assert.equal(parsed.fieldSources.description, '#productDescription');
});

test('parseListingHtml handles book layouts and A+ description fallback', () => {
  const bookHtml = `
    <html>
      <body>
        <span id="ebooksProductTitle">Clean Code: A Handbook of Agile Software Craftsmanship</span>
        <div id="bookDescription_feature_div"><noscript>Practical guide to writing clean, maintainable code.</noscript></div>
      </body>
    </html>
  `;
  const book = parseListingHtml(bookHtml);
  assert.equal(book.title, 'Clean Code: A Handbook of Agile Software Craftsmanship');
  assert.equal(book.description, 'Practical guide to writing clean, maintainable code.');
  assert.equal(book.fieldSources.description, '#bookDescription_feature_div');

  const aplusHtml = `
    <html>
      <body>
        <h1 id="title">Compact USB-C Hub</h1>
        <div id="aplus"><p>Expand one USB-C port into HDMI and USB 3.0.</p></div>
      </body>
    </html>
  `;
  const aplus = parseListingHtml(aplusHtml);
  assert.equal(aplus.title, 'Compact USB-C Hub');
  assert.equal(aplus.description, 'Expand one USB-C port into HDMI and USB 3.0.');
  assert.equal(aplus.fieldSources.description, '#aplus');
});

test('isBlockedOrCaptchaPage detects robot checks and continue-shopping soft blocks', () => {
  const captchaHtml = '<html><head><title>Robot Check</title></head><body>Type the characters you see</body></html>';
  assert.equal(isBlockedOrCaptchaPage(captchaHtml, cheerio.load(captchaHtml)), true);

  const softBlockHtml =
    '<html><head><title>Amazon.com</title></head><body>Click the button below to continue shopping</body></html>';
  assert.equal(isBlockedOrCaptchaPage(softBlockHtml, cheerio.load(softBlockHtml)), true);

  const validHtml = '<html><head><title>Product Page</title></head><body><span id="productTitle">Valid</span></body></html>';
  assert.equal(isBlockedOrCaptchaPage(validHtml, cheerio.load(validHtml)), false);
});

test('validateOptimizedOutput enforces title length, 3-5 bullets, and 3-5 unique keywords', () => {
  const valid = validateOptimizedOutput({
    optimizedTitle: '32oz Insulated Stainless Steel Water Bottle with Leakproof Lid',
    optimizedBullets: ['24-hour cold retention', 'Food-grade steel', 'Fits cup holders'],
    optimizedDescription: 'Built for daily hydration at the gym, office, or outdoors.',
    suggestedKeywords: ['vacuum flask', 'travel mug', 'gym bottle', 'Vacuum Flask'],
  });

  assert.equal(valid.optimizedBullets.length, 3);
  assert.equal(valid.suggestedKeywords.length, 3);

  // Title > 200 characters must fail
  assert.throws(
    () =>
      validateOptimizedOutput({
        optimizedTitle: 'A'.repeat(201),
        optimizedBullets: ['B1', 'B2', 'B3'],
        optimizedDescription: 'Valid description text.',
        suggestedKeywords: ['k1', 'k2', 'k3'],
      }),
    /200-character limit/
  );

  // Fewer than 3 bullets must fail
  assert.throws(
    () =>
      validateOptimizedOutput({
        optimizedTitle: 'Valid Title',
        optimizedBullets: ['Only one', 'Only two'],
        optimizedDescription: 'Valid description text.',
        suggestedKeywords: ['k1', 'k2', 'k3'],
      }),
    /3 to 5 bullet points/
  );

  // Fewer than 3 or more than 5 keywords must fail
  assert.throws(
    () =>
      validateOptimizedOutput({
        optimizedTitle: 'Valid Title',
        optimizedBullets: ['B1', 'B2', 'B3'],
        optimizedDescription: 'Valid description text.',
        suggestedKeywords: ['k1', 'k2'],
      }),
    /3 to 5 unique keywords/
  );
});

test('scoreListingQuality flags banned promotional phrases and computes score delta', () => {
  const original = {
    title: 'BEST SELLER #1 Bottle',
    bullets: ['Free shipping today'],
    description: '',
  };

  const optimized = {
    title: '32oz Insulated Stainless Steel Water Bottle with Leakproof Spout Lid',
    bullets: [
      'Double-wall insulation keeps drinks cold up to 24 hours',
      'Durable 18/8 BPA-free stainless steel construction',
      'Wide-mouth opening simplifies cleaning and ice refills',
    ],
    description:
      'Stay hydrated throughout workdays, workouts, and weekend travel with a durable vacuum-insulated stainless steel bottle.',
    suggestedKeywords: ['vacuum flask', 'gym bottle', 'insulated tumbler', 'hydration gear'],
  };

  const result = scoreListingQuality(original, optimized);
  assert.ok(result.originalChecks.complianceIssues.length >= 2);
  assert.equal(result.optimizedChecks.complianceIssues.length, 0);
  assert.ok(result.optimizedScore > result.originalScore);
  assert.equal(result.scoreDelta, result.optimizedScore - result.originalScore);
});

test('optimizeListing handles mocked Gemini success, SAFETY block, and MAX_TOKENS truncation', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-key';

  try {
    const mockSuccessClient = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            optimizedTitle: 'Apple iPhone 13 128GB Blue Unlocked Smartphone with A15 Bionic',
            optimizedBullets: ['Super Retina XDR display', 'Dual-camera system', 'A15 Bionic performance'],
            optimizedDescription: 'Experience fast performance and vivid display quality.',
            suggestedKeywords: ['mobile phone', 'ios smartphone', 'dual camera phone'],
          }),
          candidates: [{ finishReason: 'STOP' }],
          usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 85 },
        }),
      },
    };

    const output = await optimizeListing(
      { asin: 'B09G9BL5CP', title: 'iPhone 13', bullets: ['Fast chip'], description: '' },
      { client: mockSuccessClient }
    );
    assert.equal(output.suggestedKeywords.length, 3);
    assert.equal(output.metadata.promptTokens, 120);
    assert.equal(output.metadata.outputTokens, 85);

    const mockSafetyClient = {
      models: {
        generateContent: async () => ({
          text: '',
          candidates: [{ finishReason: 'SAFETY' }],
        }),
      },
    };
    await assert.rejects(
      () => optimizeListing({ asin: 'B09G9BL5CP', title: 'Item', bullets: [], description: '' }, { client: mockSafetyClient }),
      /safety filters/
    );

    const mockTruncatedClient = {
      models: {
        generateContent: async () => ({
          text: '{"optimizedTitle": "Cut off...',
          candidates: [{ finishReason: 'MAX_TOKENS' }],
        }),
      },
    };
    await assert.rejects(
      () => optimizeListing({ asin: 'B09G9BL5CP', title: 'Item', bullets: [], description: '' }, { client: mockTruncatedClient }),
      /truncated/
    );
  } finally {
    process.env.GEMINI_API_KEY = prevKey;
  }
});
