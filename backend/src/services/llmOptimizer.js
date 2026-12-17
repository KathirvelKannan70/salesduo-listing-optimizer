const { GoogleGenAI } = require('@google/genai');

// Build a grounded, strictly structured prompt so the model relies on fetched product facts
function buildOptimizationPrompt(original) {
  const bulletsBlock =
    original.bullets && original.bullets.length > 0
      ? JSON.stringify(original.bullets, null, 2)
      : '[] (No bullet points were present on the original page)';

  const descriptionBlock = original.description
    ? original.description
    : '(No product description was present on the original page — derive a truthful, concise description strictly from the title and bullet points.)';

  return `You are an Amazon listing optimization specialist.
Given the original Amazon product listing details below, rewrite the copy to improve clarity, search relevance, and conversion while staying 100% faithful to the product facts provided.

Rules:
1. Stay grounded in the provided ASIN details only — do not invent specs, materials, warranties, certifications, or claims not supported by the source text.
2. Follow Amazon listing policies: no promotional claims ("Best Seller", "Free Shipping", "#1"), no ALL-CAPS spam, no competitor brand names, and no unverified medical or guaranteed claims.
3. Return ONLY valid JSON (no markdown fences, no commentary) matching this exact schema:
{
  "optimizedTitle": "string (keyword-rich, clear, readable, under 200 characters)",
  "optimizedBullets": ["string (3 to 5 concise, benefit-driven bullet points)"],
  "optimizedDescription": "string (persuasive, well-structured, Amazon-compliant product description)",
  "suggestedKeywords": ["string (strictly 3 to 5 new relevant search keywords not already stuffed in the title)"]
}

ASIN: ${original.asin || 'N/A'}
Original Title: ${original.title}
Original Bullets: ${bulletsBlock}
Original Description: ${descriptionBlock}`;
}

// Strips optional ```json ... ``` fences in case the LLM wraps its JSON output
function extractJsonText(rawText) {
  const trimmed = (rawText || '').trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fencedMatch ? fencedMatch[1].trim() : trimmed;
}

// Validates that the parsed JSON meets every assignment constraint before persisting or rendering
function validateOptimizedOutput(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('LLM response was not a JSON object.');
  }

  const optimizedTitle =
    typeof parsed.optimizedTitle === 'string' ? parsed.optimizedTitle.trim() : '';
  const optimizedDescription =
    typeof parsed.optimizedDescription === 'string' ? parsed.optimizedDescription.trim() : '';

  const optimizedBullets = Array.isArray(parsed.optimizedBullets)
    ? parsed.optimizedBullets
        .filter((item) => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
    : [];

  const rawKeywords = Array.isArray(parsed.suggestedKeywords)
    ? parsed.suggestedKeywords
        .filter((item) => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
    : [];

  // Deduplicate keywords case-insensitively while preserving order
  const seen = new Set();
  const suggestedKeywords = rawKeywords.filter((kw) => {
    const key = kw.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  if (!optimizedTitle) {
    throw new Error('LLM response is missing a valid optimizedTitle.');
  }

  if (optimizedBullets.length === 0) {
    throw new Error('LLM response must include at least one bullet point in optimizedBullets.');
  }

  if (!optimizedDescription) {
    throw new Error('LLM response is missing a valid optimizedDescription.');
  }

  if (suggestedKeywords.length < 3 || suggestedKeywords.length > 5) {
    throw new Error(
      `LLM response must include 3 to 5 suggestedKeywords, received ${suggestedKeywords.length}.`
    );
  }

  return {
    optimizedTitle,
    optimizedBullets,
    optimizedDescription,
    suggestedKeywords,
  };
}

// Calls Gemini API with the fetched product context and returns validated optimization output
async function optimizeListing(original) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    const err = new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key to backend/.env.'
    );
    err.status = 500;
    throw err;
  }

  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const ai = new GoogleGenAI({ apiKey });
  const prompt = buildOptimizationPrompt(original);

  let rawText;
  try {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        temperature: 0.4,
        responseMimeType: 'application/json',
      },
    });
    rawText = response.text;
  } catch (err) {
    const status = err.status === 429 ? 429 : 502;
    const message =
      err.status === 429
        ? 'Gemini API rate limit reached. Please wait a moment and try again.'
        : `Gemini API request failed: ${err.message || 'Unknown error'}`;
    const wrapped = new Error(message);
    wrapped.status = status;
    throw wrapped;
  }

  let parsed;
  try {
    parsed = JSON.parse(extractJsonText(rawText));
  } catch {
    const err = new Error('LLM returned malformed JSON. Please retry the optimization.');
    err.status = 502;
    throw err;
  }

  try {
    return validateOptimizedOutput(parsed);
  } catch (validationErr) {
    const err = new Error(`Incomplete LLM response: ${validationErr.message}`);
    err.status = 502;
    throw err;
  }
}

module.exports = {
  buildOptimizationPrompt,
  validateOptimizedOutput,
  optimizeListing,
};
