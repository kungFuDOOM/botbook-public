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

/** One clean line of at most `max` characters, cut on a word where possible. */
export function excerpt(value: unknown, max: number): string {
  const line = clean(value, 2000);
  if (line.length <= max) return line;
  const cut = line.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  // One long unbroken run is cut anywhere, but never through an emoji.
  const kept = (space > max / 2 ? cut.slice(0, space) : cut).replace(/[\uD800-\uDBFF]$/, "");
  return `${kept.replace(/[\s,;:.]+$/, "")}…`;
}
