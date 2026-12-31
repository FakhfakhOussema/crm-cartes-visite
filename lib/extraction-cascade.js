import { extractWithGemini } from "@/lib/gemini-extract";
import { extractWithGroq } from "@/lib/groq-extract";
import { extractWithOpenRouter } from "@/lib/openrouter-extract";
import { TOTAL_FAILURE_MESSAGE } from "@/lib/extraction-shared";

const TOTAL_BUDGET_MS = 55_000; // the route's maxDuration: 60 s
const MIN_PROVIDER_MS = 4000; // no point starting a provider if less time than this is left

// Order of the providers. `budgetMs`: maximum duration of each one, so that a slow provider always leaves enough
// time for the following ones.
const PROVIDERS = [
  { id: "gemini", label: "Gemini", extract: extractWithGemini, budgetMs: 22_000 },
  { id: "groq", label: "Groq", extract: extractWithGroq, budgetMs: 14_000 },
  { id: "openrouter", label: "OpenRouter", extract: extractWithOpenRouter, budgetMs: 25_000 },
];

// Cascading extraction of a business card: Gemini, then Groq, then OpenRouter. A provider without a key is skipped.
// `apiKeys`: { gemini, groq, openrouter }. Every step is logged (Vercel > Logs, search "[extract]"). Returns:
//   { ok: true, data, source, model, attempts }
//   { ok: false, status, error, attempts }
//   { ok: false, aborted: true }             the client left
// `attempts`: everything that was tried, in order, shown to the user:
//   [{ source, model, status: "success" | "failed" | "skipped", reason, seconds }]
export async function extractCard({
  apiKeys,
  mimeType,
  base64,
  signal,
  log = (message) => console.log(message),
}) {
  const startedAt = Date.now();
  const deadline = startedAt + TOTAL_BUDGET_MS;
  const elapsed = () => `${((Date.now() - startedAt) / 1000).toFixed(1)} s`;
  const attempts = [];
  const skip = (source, reason) => attempts.push({ source, status: "skipped", reason });

  log(
    `[extract] Start: ${mimeType} image (${Math.round((base64.length * 3) / 4 / 1024)} KB) | ${PROVIDERS.map(({ id, label }) => `${label}: ${apiKeys[id] ? "key present" : "key MISSING"}`).join(" | ")}`,
  );

  for (const { id, label, extract, budgetMs } of PROVIDERS) {
    if (!apiKeys[id]) {
      skip(id, "no API key configured");
      continue;
    }
    const remaining = deadline - Date.now();
    if (remaining < MIN_PROVIDER_MS) {
      skip(id, "not tried, no time left");
      continue;
    }

    const result = await extract({
      apiKey: apiKeys[id],
      mimeType,
      base64,
      signal,
      budgetMs: Math.min(budgetMs, remaining),
      log,
      onAttempt: ({ model, ok, reason, ms }) =>
        attempts.push({
          source: id,
          model,
          status: ok ? "success" : "failed",
          reason,
          seconds: (ms / 1000).toFixed(1),
        }),
    });
    if (result.ok) {
      log(`[extract] Done: success via ${label} (${result.model}) in ${elapsed()}`);
      return { ok: true, data: result.data, source: id, model: result.model, attempts };
    }
    if (result.aborted) return { ok: false, aborted: true };
    if (result.fatal) {
      // The image itself is the problem: another provider would not change anything.
      log(`[extract] Done: permanent error (${result.fatal.error}) — ${elapsed()}`);
      return { ok: false, ...result.fatal, attempts };
    }
  }

  log(`[extract] Done: TOTAL FAILURE after ${elapsed()}`);
  return { ok: false, status: 502, error: TOTAL_FAILURE_MESSAGE, attempts };
}
