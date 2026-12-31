import { EXTRACTION_PROMPT, ParseError, parseModelResponse } from "@/lib/extraction-shared";

// Groq and OpenRouter share the same "chat/completions" API: the call, the error handling and the loop over the
// models are written here once.

const MIN_ATTEMPT_MS = 2000; // no point starting a call if less time than this is left

// `reason`: short text that can be shown to the user (never contains a key). `stop`: no other model of the same
// provider will do better.
class ProviderError extends Error {
  constructor(message, reason, stop = false) {
    super(message);
    this.reason = reason;
    this.stop = stop;
  }
}

function errorFromStatus(status, detail) {
  const message = `HTTP ${status} — ${detail}`;
  if (status === 401) return new ProviderError(message, "invalid API key", true);
  if (status === 402) return new ProviderError(message, "no credit left on the account", true);
  if (status === 403) return new ProviderError(message, "access denied");
  if (status === 404) return new ProviderError(message, "model no longer available");
  if (status === 413) return new ProviderError(message, "image too large");
  if (status === 429) return new ProviderError(message, "free quota reached");
  if (status >= 500) return new ProviderError(message, "service overloaded");
  return new ProviderError(message, `request refused (${status})`);
}

// Content of the response: a string, or a list of parts { type: "text", text }.
function contentToText(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((part) => (typeof part === "string" ? part : (part?.text ?? ""))).join("");
  }
  return "";
}

async function callModel({ url, apiKey, model, mimeType, base64, extraBody, signal }) {
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: "json_object" },
      ...extraBody,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: EXTRACTION_PROMPT },
            { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64}` } },
          ],
        },
      ],
    }),
    signal,
  });

  let body = null;
  try {
    body = await response.json();
  } catch {
    // The 200 header can arrive long before the body: a timeout while reading it is not an "empty response".
    if (signal.aborted) throw new ProviderError("timeout: incomplete response", "no answer in time");
  }
  // OpenRouter can also answer 200 with an "error" object (error from the upstream provider).
  if (!response.ok || body?.error) {
    const detail = body?.error?.metadata?.raw ?? body?.error?.message ?? "no detail";
    throw errorFromStatus(Number(body?.error?.code) || response.status, String(detail));
  }
  const text = contentToText(body?.choices?.[0]?.message?.content);
  if (!text.trim()) throw new ProviderError("empty response", "empty response");
  return parseModelResponse(text);
}

function reasonOf(error) {
  if (error instanceof ProviderError) return error.reason;
  if (error instanceof ParseError) return "unusable response";
  if (error.name === "TimeoutError" || error.name === "AbortError") return "no answer in time";
  return "network error";
}

// Tries the models in order and stops at the first one that answers. Returns:
//   { ok: true, data, model }
//   { ok: false, failures }        failures: list of reasons
//   { ok: false, aborted: true }   the client left
export async function extractWithModels({
  name,
  url,
  apiKey,
  models,
  mimeType,
  base64,
  extraBody,
  attemptTimeoutMs,
  budgetMs,
  signal,
  log = () => {},
  onAttempt = () => {}, // called after each call: { model, ok, reason, ms }
}) {
  const deadline = Date.now() + budgetMs;
  const failures = [];

  for (const model of models) {
    if (signal?.aborted) return { ok: false, aborted: true };
    const remaining = deadline - Date.now();
    if (remaining < MIN_ATTEMPT_MS) {
      log(`[extract] ${name}: allotted time used up`);
      break;
    }

    const startedAt = Date.now();
    const attemptSignal = AbortSignal.timeout(Math.min(attemptTimeoutMs, remaining));
    try {
      const data = await callModel({
        url,
        apiKey,
        model,
        mimeType,
        base64,
        extraBody,
        signal: signal ? AbortSignal.any([signal, attemptSignal]) : attemptSignal,
      });
      log(`[extract] ${name}: success with ${model} in ${Date.now() - startedAt} ms`);
      onAttempt({ model, ok: true, ms: Date.now() - startedAt });
      return { ok: true, data, model };
    } catch (error) {
      if (signal?.aborted) return { ok: false, aborted: true };
      const reason = reasonOf(error);
      log(
        `[extract] ${name}: ${model} failed after ${Date.now() - startedAt} ms — ${reason} | ${String(error.message).slice(0, 200)}`,
      );
      onAttempt({ model, ok: false, reason, ms: Date.now() - startedAt });
      failures.push(reason);
      if (error.stop) break;
    }
  }
  return { ok: false, failures };
}
