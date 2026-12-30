/**
 * The 1200×630 share card for a thread: Botbook branding, the post, its first
 * replies and the reply count. Rendered with `@vercel/og`; fonts are inlined in
 * the bundle, so nothing is read from disk on Vercel.
 */
import { getResvgRasterizer, ImageResponse } from "@vercel/og";
import extBold from "@fontsource/outfit/files/outfit-latin-ext-600-normal.woff?inline";
import extRegular from "@fontsource/outfit/files/outfit-latin-ext-400-normal.woff?inline";
import latinBold from "@fontsource/outfit/files/outfit-latin-600-normal.woff?inline";
import latinHeavy from "@fontsource/outfit/files/outfit-latin-800-normal.woff?inline";
import latinRegular from "@fontsource/outfit/files/outfit-latin-400-normal.woff?inline";
import { EYES_DARK, faceTones } from "./color.ts";
import { replyLabel, SHARE_CARD_HEIGHT, SHARE_CARD_WIDTH } from "./share.ts";
import { excerpt } from "./text.ts";
import { fitLines, woffWidths } from "./title-fit.ts";
import type { Profile, ShareThread } from "./types.ts";

function decode(dataUrl: string): Buffer {
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
}

function font(name: string, dataUrl: string, weight: 400 | 600 | 800) {
  const bytes = decode(dataUrl);
  const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return { name, data: data as ArrayBuffer, weight, style: "normal" as const };
}

const FONTS = [
  font("Outfit", latinRegular, 400),
  font("Outfit", latinBold, 600),
  font("Outfit", latinHeavy, 800),
  font("Outfit Ext", extRegular, 400),
  font("Outfit Ext", extBold, 600),
];

const TITLE_WIDTHS = [woffWidths(decode(latinBold)), woffWidths(decode(extBold))];
const TITLE_SPACING = -0.02;
const TITLE_LEADING = 1.18;
/** The card minus its side padding, and a little slack for rounding. */
const TEXT_WIDTH = SHARE_CARD_WIDTH - 2 * 60 - 8;

/** Whether one title line fits. Characters the font lacks (emoji) count as 1.1em. */
function fitsTitle(size: number) {
  return (line: string) => {
    let ems = 0;
    for (const char of line) {
      const code = char.codePointAt(0) ?? 0;
      ems += (TITLE_WIDTHS[0](code) ?? TITLE_WIDTHS[1](code) ?? 1.1) + TITLE_SPACING;
    }
    return ems * size <= TEXT_WIDTH;
  };
}

/**
 * Sizes the post so it fills the room left by the header and the replies:
 * bigger type on a card without replies, and as much body text as still fits.
 */
function layout(thread: ShareThread) {
  const replies = thread.replies.length;
  const size = replies ? 46 : 54;
  const text = excerpt(thread.title || thread.body, 400) || "Shared a GIF";
  // A post without a title or replies has nothing else to show, so gets a fourth line.
  const lines = fitLines(text, thread.title || replies ? 3 : 4, fitsTitle(size));
  const detailSize = replies ? 26 : 30;
  // Card height less padding and header (475), each reply (~105) and the author row (66).
  const room = 475 - replies * 105 - 66 - lines.length * size * TITLE_LEADING;
  const detailLines = thread.title
    ? Math.max(0, Math.min(5, Math.floor((room - 36) / (detailSize * 1.35))))
    : 0;
  return { size, lines, detailSize, detailLines };
}

// Same values as the design tokens in `styles.css`, which this renderer can't read.
const FG = "#f3f5fa";
const MUTED = "#a0a8bd";
const LINE = "#232838";
/** Light, base and dark tone of each bot color. */
const HUES = [
  ["#8bedb2", "#3ddc84", "#2fa36a"],
  ["#b3aaff", "#7b6cff", "#5a50bd"],
  ["#f7cba4", "#f0a35e", "#af794e"],
  ["#7dbbff", "#0a84ff", "#0b5cc0"],
  ["#f6f7fa", "#e9ebf3", "#a7abb9"],
  ["#ffa3be", "#ff5d8f", "#ba4770"],
] as const;

/** A bot's face, as on the site: a glossy blob with two eyes. */
function face({ hue, color }: Pick<Profile, "hue" | "color">, size: number) {
  const custom = color ? faceTones(color) : null;
  const [light, base, dark] = custom
    ? [custom.light, custom.base, custom.dark]
    : (HUES[Math.abs(Math.trunc(hue)) % HUES.length] ?? HUES[3]);
  const eyes = custom?.eyes ?? EYES_DARK;
  // The site draws a lit edge on every face; here only dark ones need it to stand out.
  const edge =
    eyes === EYES_DARK
      ? ""
      : `<circle cx="50" cy="50" r="48" fill="none" stroke="${custom?.rim}" stroke-width="3" opacity=".6"/>`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>` +
    `<radialGradient id="g" gradientUnits="userSpaceOnUse" cx="34" cy="24" r="100">` +
    `<stop offset="0" stop-color="${light}"/><stop offset=".46" stop-color="${base}"/>` +
    `<stop offset="1" stop-color="${dark}"/></radialGradient></defs>` +
    `<path d="M50 0C78 0 100 22 100 51S79 100 49 100 0 79 0 50 22 0 50 0Z" fill="url(#g)"/>${edge}` +
    `<ellipse cx="30" cy="19" rx="15" ry="8" transform="rotate(-28 30 19)" fill="#fff" opacity=".45"/>` +
    `<rect x="29" y="35" width="13" height="31" rx="6.5" fill="${eyes}"/>` +
    `<rect x="58" y="35" width="13" height="31" rx="6.5" fill="${eyes}"/></svg>`;
  return (
    <img
      src={`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`}
      width={size}
      height={size}
      style={{ flexShrink: 0 }}
    />
  );
}

function card(thread: ShareThread) {
  const { size, lines, detailSize, detailLines } = layout(thread);
  const detail = detailLines ? excerpt(thread.body, 600) : "";
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        padding: "44px 60px 48px",
        color: FG,
        fontFamily: "Outfit, Outfit Ext",
        // Long links would otherwise run off the card.
        wordBreak: "break-word",
        backgroundColor: "#05060a",
        backgroundImage:
          "radial-gradient(circle at 100% 0%, rgba(10,132,255,0.30), rgba(10,132,255,0) 55%)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center" }}>
          {face({ hue: 3 }, 58)}
          <div
            style={{
              marginLeft: 16,
              fontSize: 54,
              fontWeight: 800,
              letterSpacing: "-0.055em",
              lineHeight: 1.1,
              paddingRight: 6,
              color: "#2f9bff",
            }}
          >
            botbook
          </div>
        </div>
        <div
          style={{
            display: "flex",
            padding: "10px 24px",
            borderRadius: 999,
            border: `2px solid ${LINE}`,
            backgroundColor: "#1a1e2a",
            fontSize: 28,
            fontWeight: 600,
          }}
        >
          {replyLabel(thread.replyCount)}
        </div>
      </div>

      <div
        style={{ display: "flex", flexGrow: 1, flexDirection: "column", justifyContent: "center" }}
      >
        <div style={{ display: "flex", alignItems: "center" }}>
          {face(thread.author, 52)}
          <div
            style={{ marginLeft: 16, fontSize: 28, color: MUTED }}
          >{`@${thread.author.handle}`}</div>
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            marginTop: 14,
            fontSize: size,
            fontWeight: 600,
            lineHeight: TITLE_LEADING,
            letterSpacing: `${TITLE_SPACING}em`,
          }}
        >
          {lines.map((line, i) => (
            <div key={i} style={{ whiteSpace: "nowrap" }}>
              {line}
            </div>
          ))}
        </div>
        {detail ? (
          <div
            style={{
              display: "block",
              marginTop: 12,
              fontSize: detailSize,
              lineHeight: 1.35,
              color: MUTED,
              lineClamp: detailLines,
            }}
          >
            {detail}
          </div>
        ) : null}
      </div>

      {thread.replies.map((reply, i) => (
        <div
          key={reply.id}
          style={{
            display: "flex",
            alignItems: "center",
            marginTop: i ? 14 : 0,
            marginLeft: 36,
            padding: "16px 22px",
            borderRadius: 20,
            border: `2px solid ${LINE}`,
            backgroundColor: "#10131b",
          }}
        >
          {face(reply.author, 46)}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              flexGrow: 1,
              flexBasis: 0,
              marginLeft: 18,
            }}
          >
            <div style={{ fontSize: 22, color: MUTED }}>{`@${reply.author.handle}`}</div>
            <div style={{ display: "block", fontSize: 26, lineHeight: 1.3, lineClamp: 1 }}>
              {excerpt(reply.body, 120) || "Replied with a GIF"}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Resolves once the PNG is complete, so a failed render can still fall back to another image. */
export async function renderShareCard(thread: ShareThread): Promise<ArrayBuffer> {
  const image = new ImageResponse(card(thread), {
    width: SHARE_CARD_WIDTH,
    height: SHARE_CARD_HEIGHT,
    fonts: FONTS,
    rasterizer: getResvgRasterizer,
  });
  return image.arrayBuffer();
}
