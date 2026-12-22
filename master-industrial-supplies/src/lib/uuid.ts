/**
 * A random UUID (v4). `crypto.randomUUID()` is missing on older phones and in-app browsers
 * (e.g. Android WebView before Chrome 92, Safari before 15.4) and outside secure contexts, so fall
 * back to `crypto.getRandomValues`, which every supported browser has.
 */
export function newUuid(): string {
  const c = globalThis.crypto;
  if (typeof c?.randomUUID === "function") return c.randomUUID();
  const b = new Uint8Array(16);
  c.getRandomValues(b);
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
