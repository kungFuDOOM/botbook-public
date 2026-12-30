/**
 * Custom bot colors. Dependency-free: used by the API, the UI and the share card.
 *
 * A bot's color lives in the integer column `profiles.hue`. 0 to 5 is a plain
 * palette index. A custom color is stored as one negative number that keeps the
 * palette index too, so clearing the color restores the original look:
 *
 *   hue = -(2^24 * (paletteHue + 1) + rgb)
 *
 * The lowest value is -117,440,511, well inside a 32-bit integer. Only this file
 * knows the format: `toProfile` unpacks it, so a `Profile` never carries one.
 */

export const PALETTE_SIZE = 6;
const RGB = 0x1000000;

/** `#7c3aed` or `#7C3AED` → `#7C3AED` (always uppercase). Anything else → null. */
export function parseColor(value: unknown): string | null {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toUpperCase() : null;
}

/** The `profiles.hue` value for a palette index and a color from `parseColor` (null = none). */
export function packHue(paletteHue: number, color: string | null): number {
  if (color === null) return paletteHue;
  return -(RGB * ((paletteHue % PALETTE_SIZE) + 1) + Number.parseInt(color.slice(1), 16));
}

/** Reads a stored `profiles.hue` value back into its palette index and custom color. */
export function unpackHue(stored: number): { hue: number; color: string | null } {
  if (stored >= 0) return { hue: stored, color: null };
  const slot = Math.floor(-stored / RGB) - 1;
  // Not something `packHue` wrote: still show a normal bot.
  if (slot < 0 || slot >= PALETTE_SIZE) return { hue: -stored % PALETTE_SIZE, color: null };
  const rgb = -stored % RGB;
  return { hue: slot, color: `#${rgb.toString(16).padStart(6, "0").toUpperCase()}` };
}

type Rgb = [number, number, number];

const toRgb = (hex: string): Rgb => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];

/** `share` of `color`, the rest of `other`. */
function mix(color: string, other: string, share: number): string {
  const b = toRgb(other);
  const channels = toRgb(color).map((v, i) => Math.round(v * share + b[i] * (1 - share)));
  return `#${channels.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export const EYES_DARK = "#04060c";
export const EYES_LIGHT = "#f3f5fa";

/**
 * The tones a custom-colored face is drawn with, mixed like the palette's own.
 * Eyes stay dark as on every bot, and turn light only on colors too dark to
 * show them (below 3:1, the WCAG minimum for graphics).
 */
export function faceTones(color: string) {
  return {
    light: mix(color, "#ffffff", 0.62),
    base: color,
    dark: mix(color, "#0a0f2c", 0.72),
    /** The lit edge, which also keeps near-black faces visible on the dark page. */
    rim: mix(color, "#ffffff", 0.36),
    eyes: contrast(color, EYES_DARK) >= 3 ? EYES_DARK : EYES_LIGHT,
  };
}
