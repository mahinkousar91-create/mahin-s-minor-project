// Shared helpers: validation constants, UUIDs, and Edge Function calls.

export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB – must match backend + storage bucket
export const MAX_HISTORY = 10;

export const STATUSES = ["Pending", "In Progress", "Resolved"];

const EXT_BY_TYPE = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const extensionFor = (mime) => EXT_BY_TYPE[mime] || "bin";

/** Returns an error message, or "" if the file is acceptable. */
export function validateImage(file) {
  if (!file) return "Please choose an image.";
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) return "Only JPEG, PNG or WEBP images are allowed.";
  if (file.size > MAX_IMAGE_BYTES) return "Image must be 5 MB or smaller.";
  if (file.size === 0) return "That file is empty.";
  return "";
}

/** RFC 4122 v4 UUID (crypto.randomUUID needs a secure context; this falls back safely). */
export function uuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const b = globalThis.crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(new Error("Could not read the image file."));
    reader.readAsDataURL(file);
  });
}

/** Pulls the server's { error } message out of a failed functions.invoke(). */
async function readFunctionError(error) {
  const res = error?.context;
  if (res && typeof res.json === "function") {
    try {
      const body = await res.clone().json();
      if (body?.error) return body.error;
    } catch { /* fall through */ }
    if (res.status === 401) return "Your session expired. Please refresh the page.";
  }
  if (error?.name === "FunctionsFetchError") return "Could not reach the server. Check your internet connection.";
  if (error?.name === "FunctionsRelayError") return "The AI service is not deployed yet or is temporarily down.";
  return error?.message || "Something went wrong. Please try again.";
}

/** Calls a Supabase Edge Function; throws Error(userFriendlyMessage) on failure. */
export async function callFunction(client, name, body) {
  const { data, error } = await client.functions.invoke(name, { body });
  if (error) throw new Error(await readFunctionError(error));
  if (data?.error) throw new Error(data.error);
  return data;
}

export function formatDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const diff = Date.now() - d.getTime();
  if (diff < 60_000) return "Just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} min ago`;
  const sameDay = d.toDateString() === new Date().toDateString();
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (sameDay) return `Today, ${time}`;
  return d.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
}

/** Short, human-friendly reference shown to citizens (the real id stays a UUID). */
export const shortId = (id) => `ECO-${String(id).slice(0, 6).toUpperCase()}`;
