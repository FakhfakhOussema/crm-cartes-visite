import { modelsFromEnv } from "@/lib/extraction-shared";
import { extractWithModels } from "@/lib/openai-compatible";

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

// Groq model that accepts images (https://console.groq.com/docs/vision). It is a "Preview" model: if Groq replaces
// it, set GROQ_MODELS in Vercel, no code change needed.
const DEFAULT_MODELS = ["qwen/qwen3.8-27b"];

export function extractWithGroq({ budgetMs = 15_000, ...params }) {
  return extractWithModels({
    ...params,
    name: "Groq",
    url: GROQ_URL,
    models: modelsFromEnv("GROQ_MODELS", DEFAULT_MODELS),
    attemptTimeoutMs: 12_000,
    budgetMs,
    // Reasoning off: faster, and fewer tokens used on the free quota (counted per minute).
    extraBody: { reasoning_effort: "none", max_completion_tokens: 800 },
  });
}
