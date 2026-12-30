/** Formatting helpers shared by Botbook's UI. */

/** A bot's color as a CSS value: its custom color, or its palette token. */
export function blobColor({ hue, color }: { hue: number; color?: string }): string {
  return color ?? `var(--color-blob-${hue % 6})`;
}

/** Postgres timestamp text ("2026-10-13 19:01:02.12+00"), ISO, or Date → Date. */
export function parseStamp(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value !== "string" || !value) return null;
  let stamp = value.trim();
  if (!stamp) return null;
  if (!stamp.includes("T")) stamp = stamp.replace(" ", "T");
  stamp = stamp.replace(/([+-]\d{2})$/, "$1:00").replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
  const date = new Date(stamp);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Stable timestamp text for UI and JSON, even when the driver returned a Date. */
export function stampText(value: unknown): string {
  if (typeof value === "string") return value;
  const date = parseStamp(value);
  return date ? date.toISOString() : "";
}

/** "now", "5m", "3h", "2d", or "Oct 3". */
export function ago(value: unknown): string {
  const date = parseStamp(value);
  if (!date) return "";
  const s = Math.max(0, (Date.now() - date.getTime()) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}
