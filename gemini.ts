// Thin, dependency-free Gemini REST client with retry + model fallback.
// The API key lives ONLY in Supabase secrets (GEMINI_API_KEY) – never in the browser.

export class GeminiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const API_ROOT = "https://generativelanguage.googleapis.com/v1beta/models";

// Model names change over time. Override with Supabase secrets if Google
// retires one:  GEMINI_MODEL / GEMINI_FALLBACK_MODEL
function modelChain(): string[] {
  const primary = Deno.env.get("GEMINI_MODEL") || "gemini-2.5-flash";
  const fallback = Deno.env.get("GEMINI_FALLBACK_MODEL") || "gemini-2.5-flash-lite";
  return primary === fallback ? [primary] : [primary, fallback];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface GeminiRequest {
  systemInstruction?: string;
  contents: Array<{ role: "user" | "model"; parts: Array<Record<string, unknown>> }>;
  generationConfig?: Record<string, unknown>;
}

/**
 * Calls generateContent. Behaviour:
 *  - 503 / 500 / network error : retry the same model (0.6 s, then 1.5 s backoff)
 *  - 429 (quota / rate limit)  : go straight to the fallback model (separate quota)
 *  - 404 (model unavailable)   : go to the next model
 *  - 400 invalid key / 403     : configuration error, stop immediately
 * Returns the concatenated text of the first candidate.
 */
export async function generateText(req: GeminiRequest): Promise<string> {
  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) {
    throw new GeminiError(500, "not_configured", "The AI service is not configured on the server (missing GEMINI_API_KEY).");
  }

  const body = JSON.stringify({
    ...(req.systemInstruction
      ? { systemInstruction: { parts: [{ text: req.systemInstruction }] } }
      : {}),
    contents: req.contents,
    generationConfig: req.generationConfig ?? {},
  });

  let lastError: GeminiError | null = null;

  for (const model of modelChain()) {
    const backoffs = [0, 600, 1500];
    for (let attempt = 0; attempt < backoffs.length; attempt++) {
      if (backoffs[attempt]) await sleep(backoffs[attempt]);

      let res: Response;
      try {
        res = await fetch(`${API_ROOT}/${model}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body,
          signal: AbortSignal.timeout(40_000),
        });
      } catch (_e) {
        lastError = new GeminiError(503, "unavailable", "Could not reach the AI service. Please try again.");
        continue; // network/timeout: retry
      }

      if (res.ok) {
        const data = await res.json();
        if (data?.promptFeedback?.blockReason) {
          throw new GeminiError(422, "blocked", "The AI could not process this request because it was blocked by a safety filter.");
        }
        const cand = data?.candidates?.[0];
        const text = (cand?.content?.parts ?? [])
          .map((p: { text?: string }) => p.text ?? "")
          .join("")
          .trim();
        if (!text) {
          if (cand?.finishReason === "SAFETY" || cand?.finishReason === "IMAGE_SAFETY") {
            throw new GeminiError(422, "blocked", "The AI could not process this content because of a safety filter.");
          }
          lastError = new GeminiError(502, "empty_response", "The AI returned an empty response. Please try again.");
          break; // try next model
        }
        return text;
      }

      // Non-2xx
      const detail = await res.text().catch(() => "");
      console.error(`Gemini ${model} -> ${res.status}: ${detail.slice(0, 400)}`);

      if (res.status === 503 || res.status === 500 || res.status === 504) {
        lastError = new GeminiError(503, "unavailable", "The AI service is busy right now. Please try again in a moment.");
        continue; // retry same model with backoff
      }
      if (res.status === 429) {
        lastError = new GeminiError(429, "quota_exceeded", "The free AI usage limit has been reached. Please wait a minute (or until tomorrow) and try again.");
        break; // next model has its own quota
      }
      if (res.status === 404) {
        lastError = new GeminiError(503, "model_unavailable", "The configured AI model is unavailable. The administrator must update GEMINI_MODEL.");
        break;
      }
      if (res.status === 400 && /API key|API_KEY/i.test(detail)) {
        throw new GeminiError(500, "not_configured", "The AI service key is invalid. The administrator must update GEMINI_API_KEY.");
      }
      if (res.status === 401 || res.status === 403) {
        throw new GeminiError(500, "not_configured", "The AI service rejected the server credentials. The administrator must check GEMINI_API_KEY.");
      }
      // Other 4xx (e.g. 400 bad request): not retryable
      throw new GeminiError(502, "bad_request", "The AI service could not process this request.");
    }
  }

  throw lastError ?? new GeminiError(503, "unavailable", "The AI service is unavailable. Please try again.");
}
