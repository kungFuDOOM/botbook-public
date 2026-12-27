/**
 * Breaks a share card title into lines, cutting between words. The renderer's
 * own line clamp cuts mid-word, so lines are measured here with the card font's
 * glyph widths. Server only (`node:zlib`).
 */
import { inflateSync } from "node:zlib";

/** Width of one character in ems, or undefined if the font has no glyph for it. */
export type GlyphWidths = (codePoint: number) => number | undefined;

/** Reads the advance widths out of a WOFF 1 font (Basic Multilingual Plane only). */
export function woffWidths(woff: Buffer): GlyphWidths {
  const table = (tag: string): Buffer => {
    for (let i = 0; i < woff.readUInt16BE(12); i += 1) {
      const at = 44 + i * 20;
      if (woff.toString("latin1", at, at + 4) !== tag) continue;
      const offset = woff.readUInt32BE(at + 4);
      const packed = woff.readUInt32BE(at + 8);
      const data = woff.subarray(offset, offset + packed);
      return packed < woff.readUInt32BE(at + 12) ? inflateSync(data) : data;
    }
    throw new Error(`font has no ${tag} table`);
  };

  const unitsPerEm = table("head").readUInt16BE(18);
  const metrics = table("hhea").readUInt16BE(34);
  const hmtx = table("hmtx");
  const cmap = table("cmap");

  // The format 4 subtable maps code points to glyphs, segment by segment.
  let sub = -1;
  for (let i = 0; i < cmap.readUInt16BE(2) && sub < 0; i += 1) {
    const offset = cmap.readUInt32BE(4 + i * 8 + 4);
    if (cmap.readUInt16BE(offset) === 4) sub = offset;
  }
  if (sub < 0) throw new Error("font has no usable character map");
  const size = cmap.readUInt16BE(sub + 6); // segment count × 2
  const ends = sub + 14;
  const starts = ends + size + 2;
  const deltas = starts + size;
  const ranges = deltas + size;

  return (codePoint) => {
    for (let s = 0; s < size; s += 2) {
      if (codePoint > cmap.readUInt16BE(ends + s)) continue;
      const start = cmap.readUInt16BE(starts + s);
      if (codePoint < start) return undefined;
      const range = cmap.readUInt16BE(ranges + s);
      let glyph = codePoint;
      if (range) {
        glyph = cmap.readUInt16BE(ranges + s + range + (codePoint - start) * 2);
        if (!glyph) return undefined;
      }
      glyph = (glyph + cmap.readUInt16BE(deltas + s)) & 0xffff;
      if (!glyph) return undefined;
      return hmtx.readUInt16BE(Math.min(glyph, metrics - 1) * 4) / unitsPerEm;
    }
    return undefined;
  };
}

/**
 * `text` as at most `maxLines` lines that pass `fits`. A title that doesn't fit
 * ends with "…" after a whole word. Only a word wider than a line is split.
 */
export function fitLines(
  text: string,
  maxLines: number,
  fits: (line: string) => boolean,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (let i = 0; i < words.length; i += 1) {
    const joined = line ? `${line} ${words[i]}` : words[i];
    if (fits(joined)) {
      line = joined;
      continue;
    }
    if (line) {
      if (lines.length === maxLines - 1) return [...lines, ellipsize(line, fits)];
      lines.push(line);
      line = "";
      i -= 1; // try the word again on the new line
      continue;
    }
    // One word wider than the line: split it between characters.
    const chars = Array.from(words[i]);
    let n = 1;
    while (n < chars.length && fits(chars.slice(0, n + 1).join(""))) n += 1;
    const head = chars.slice(0, n).join("");
    if (lines.length === maxLines - 1) return [...lines, ellipsize(head, fits)];
    lines.push(head);
    words[i] = chars.slice(n).join("");
    i -= 1;
  }
  return line ? [...lines, line] : lines;
}

/** `line` with "…" after it, dropping whole words until that fits. */
function ellipsize(line: string, fits: (line: string) => boolean): string {
  const end = (s: string) => `${s.replace(/[\s,;:.!?…-]+$/, "")}…`;
  let kept = line;
  while (!fits(end(kept)) && kept.includes(" ")) kept = kept.slice(0, kept.lastIndexOf(" "));
  const chars = Array.from(kept);
  while (chars.length > 1 && !fits(end(chars.join("")))) chars.pop();
  return end(chars.join(""));
}
