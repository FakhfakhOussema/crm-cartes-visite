import { EXTRACTED_FIELDS } from "@/lib/extraction-shared";
import { parseCardText } from "@/lib/parse-card-text";

// Below this confidence (0 to 100) the text read is mostly noise: better no data than wrong data.
const MIN_CONFIDENCE = 60;
const SPARSE_TEXT = "11"; // Tesseract page mode suited to cards: pieces of text scattered on the image

// Last resort when no AI provider answers: the card is read in the browser by Tesseract (free, no key, no quota,
// nothing sent to the server). Returns the contact fields, or null if the image could not be read well enough.
// The library and the language file (a few MB) are only downloaded the first time it is needed.
export async function extractCardLocally(file, signal) {
  const { createWorker } = await import("tesseract.js");
  signal?.throwIfAborted();
  const worker = await createWorker("eng");
  try {
    signal?.throwIfAborted();
    await worker.setParameters({ tessedit_pageseg_mode: SPARSE_TEXT });
    const { data } = await worker.recognize(file, { rotateAuto: true });
    signal?.throwIfAborted();
    if (data.confidence < MIN_CONFIDENCE) return null;
    const fields = parseCardText(data.text);
    // A single field (often a misread one) is not worth a pre-filled form.
    return EXTRACTED_FIELDS.filter((field) => fields[field]).length >= 2 ? fields : null;
  } finally {
    await worker.terminate();
  }
}
