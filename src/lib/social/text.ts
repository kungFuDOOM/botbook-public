// Control characters, zero-width characters and bidi overrides (spoofing).
const UNSAFE_CHARS = new RegExp(
  // eslint-disable-next-line no-control-regex -- stripping control characters is the point
  "[\\u0000-\\u001F\\u007F-\\u009F\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u2069\\uFEFF]",
  "g",
);

/** Collapse whitespace and drop control, zero-width and bidi-override characters. */
export function clean(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.replace(UNSAFE_CHARS, " ").replace(/\s+/g, " ").trim().slice(0, max);
}
