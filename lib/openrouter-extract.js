import { modelsFromEnv } from "@/lib/extraction-shared";
import { extractWithModels } from "@/lib/openai-compatible";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const CATALOGUE_URL = "https://openrouter.ai/api/v1/models";

// Tried first when they are still free. OpenRouter withdraws free models without notice: the list is therefore
// checked against its catalogue, and completed with the other free models that read images.
const PREFERRED_MODELS = [
  "nvidia/nemotron-3.5-super-vl:free",
  "google/gemma-4-26b-a4b-it:free",
  "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
];
const MAX_MODELS = 4;
const NOT_CHAT_MODELS = /decider|guard|safety|moderation/i;

const CATALOGUE_TIMEOUT_MS = 4000;
const CATALOGUE_TTL_MS = 60 * 60 * 1000;
let catalogueCache = null; // { models, expiresAt }: kept as long as the server instance lives

const readsImages = (model) =>
  model.id.endsWith(":free") &&
  !NOT_CHAT_MODELS.test(model.id) &&
  model.architecture?.input_modalities?.includes("image") &&
  model.architecture?.output_modalities?.includes("text");

async function findFreeVisionModels(signal, log) {
  if (catalogueCache && catalogueCache.expiresAt > Date.now()) return catalogueCache.models;
  try {
    const timeout = AbortSignal.timeout(CATALOGUE_TIMEOUT_MS);
    const response = await fetch(CATALOGUE_URL, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { data } = await response.json();
    const available = data.filter(readsImages).map((model) => model.id);
    const models = [
      ...PREFERRED_MODELS.filter((id) => available.includes(id)),
      ...available.filter((id) => !PREFERRED_MODELS.includes(id)),
    ].slice(0, MAX_MODELS);
    if (models.length === 0) throw new Error("no free model reads images");
    log(`[extract] OpenRouter: free vision models found: ${models.join(", ")}`);
    catalogueCache = { models, expiresAt: Date.now() + CATALOGUE_TTL_MS };
    return models;
  } catch (error) {
    log(`[extract] OpenRouter: catalogue unavailable (${error.message}), using the default list`);
    return PREFERRED_MODELS;
  }
}

export async function extractWithOpenRouter({ budgetMs = 25_000, signal, log = () => {}, ...params }) {
  const startedAt = Date.now();
  const forced = modelsFromEnv("OPENROUTER_MODELS", []);
  const models = forced.length > 0 ? forced : await findFreeVisionModels(signal, log);
  return extractWithModels({
    ...params,
    signal,
    log,
    name: "OpenRouter",
    url: OPENROUTER_URL,
    models,
    attemptTimeoutMs: 15_000,
    budgetMs: budgetMs - (Date.now() - startedAt),
    // Without this, a "reasoning" model such as nvidia/nemotron can think for 40 s to several minutes.
    extraBody: { reasoning: { enabled: false } },
  });
}
