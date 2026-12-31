// Sends the image to the /api/extract API route and returns { data, source, model, attempts }:
//   data: { lastName, firstName, email, phone, company, position, website, address }
//   source, model: AI provider that answered ("gemini", "groq" or "openrouter") and its model.
//   attempts: every model tried, in order (see lib/extraction-cascade.js).
// Throws an Error with a readable message on failure, with `attempts` (same list) and `serviceDown`
// (true: the service is at fault, not the image, so another method is worth trying); rethrows the AbortError as is if `signal` is aborted.
function extractionError(message, { attempts = [], serviceDown }) {
  return Object.assign(new Error(message), { attempts, serviceDown });
}

export async function extractCardData(file, signal) {
  const body = new FormData();
  body.append("image", file);

  let response;
  try {
    response = await fetch("/api/extract", { method: "POST", body, signal });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw extractionError("Unable to reach the analysis server. Check your connection.", { serviceDown: true });
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    // Non-JSON response (unexpected server error): handled by the generic message below.
  }

  if (!response.ok || !payload?.success) {
    throw extractionError(payload?.error ?? "The analysis failed (unexpected server response).", {
      attempts: payload?.attempts,
      // 413: photo above the size Vercel accepts, the browser can still read it.
      serviceDown: response.status >= 500 || response.status === 413,
    });
  }
  const { data, source, model, attempts = [] } = payload;
  return { data, source, model, attempts };
}
