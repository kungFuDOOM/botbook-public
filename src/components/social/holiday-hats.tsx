import { useId, type CSSProperties, type ReactNode } from "react";

/**
 * Seasonal hats, drawn on a grid where the bot's face is the 100×100 square at
 * the origin. The view box leaves room around the face, so nothing is clipped.
 */
const VIEW = { x: -25, y: -75, width: 150, height: 180 } as const;

const HAT_STYLE: CSSProperties = {
  position: "absolute",
  left: `${VIEW.x}%`,
  top: `${VIEW.y}%`,
  width: `${VIEW.width}%`,
  height: `${VIEW.height}%`,
  maxWidth: "none",
  pointerEvents: "none",
};

/** Gradient ids are per instance: a hidden copy would otherwise blank the visible ones. */
function useIds() {
  const base = useId().replace(/[^\w-]/g, "");
  return (name: string) => ({ id: `${base}-${name}`, fill: `url(#${base}-${name})` });
}

function Hat({ tilt, children }: { tilt: number; children: ReactNode }) {
  return (
    <svg
      viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`}
      style={HAT_STYLE}
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <g transform={tilt ? `rotate(${tilt} 50 50)` : undefined}>{children}</g>
    </svg>
  );
}

export type ConeColor = "gold" | "pink" | "violet" | "teal" | "azure";

/** Light, middle and shaded tones of each cone, then the color of its pattern. */
const CONES = {
  gold: { tones: ["#fff0a8", "#ffc52e", "#c97a06"], mark: "#fffbe8", pattern: "stripes" },
  pink: { tones: ["#ffa3d4", "#f4368f", "#a80f5c"], mark: "#ffe1f0", pattern: "stripes" },
  violet: { tones: ["#c9a8ff", "#8b4cf0", "#4f1fa8"], mark: "#ffd45a", pattern: "dots" },
  teal: { tones: ["#8ff5e8", "#0fb9b1", "#05706f"], mark: "#effffc", pattern: "dots" },
  azure: { tones: ["#9fdcff", "#1c9cf0", "#0a539f"], mark: "#ffd45a", pattern: "stripes" },
} as const;

const CONE = "M20 17L45.5-46Q50-55 54.5-46L80 17Q50 31 20 17Z";

/** A glossy paper cone with a tinsel band and a pom-pom. */
function ConeArt({ color }: { color: ConeColor }) {
  const id = useIds();
  const [paper, band, pom, clip] = [id("paper"), id("band"), id("pom"), id("clip")];
  const { tones, mark, pattern } = CONES[color];
  return (
    <>
      <defs>
        <radialGradient
          id={paper.id}
          gradientUnits="userSpaceOnUse"
          cx="40"
          cy="-14"
          r="54"
          fx="38"
          fy="-18"
        >
          <stop offset="0" stopColor={tones[0]} />
          <stop offset="0.45" stopColor={tones[1]} />
          <stop offset="1" stopColor={tones[2]} />
        </radialGradient>
        <linearGradient id={band.id} gradientUnits="userSpaceOnUse" x1="0" y1="14" x2="0" y2="30">
          <stop offset="0.2" stopColor="#ffffff" />
          <stop offset="1" stopColor="#c3cfea" />
        </linearGradient>
        <radialGradient id={pom.id} cx="0.36" cy="0.3" r="0.75">
          <stop offset="0.2" stopColor="#ffffff" />
          <stop offset="1" stopColor="#b9c6e8" />
        </radialGradient>
        <clipPath id={clip.id}>
          <path d={CONE} />
        </clipPath>
      </defs>
      {/* Shadow the band casts on the forehead */}
      <path
        d="M22 23Q50 36 78 23"
        stroke="#050a24"
        strokeOpacity="0.2"
        strokeWidth="8"
        strokeLinecap="round"
      />
      <path d={CONE} fill={paper.fill} />
      <g clipPath={`url(#${clip.id})`}>
        {pattern === "stripes" ? (
          <path d="M10 6L80-30M14 27L90-12" stroke={mark} strokeOpacity="0.85" strokeWidth="9" />
        ) : (
          <g fill={mark}>
            <circle cx="49" cy="-31" r="4.2" />
            <circle cx="39" cy="-9" r="5" />
            <circle cx="61" cy="-12" r="4.6" />
            <circle cx="51" cy="8" r="5.2" />
            <circle cx="28" cy="10" r="4.6" />
            <circle cx="73" cy="9" r="4.6" />
          </g>
        )}
      </g>
      <path
        d="M33 5L44-25"
        stroke="#fff"
        strokeOpacity="0.55"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <path d="M20 18Q50 32 80 18" stroke={band.fill} strokeWidth="8" strokeLinecap="round" />
      <circle cx="50" cy="-55" r="10.5" fill={pom.fill} />
    </>
  );
}

/** A midnight top hat with a gold band, rim-lit so it reads on the dark page. */
function TopHatArt() {
  const id = useIds();
  const [silk, gold] = [id("silk"), id("gold")];
  return (
    <>
      <defs>
        <linearGradient id={silk.id} gradientUnits="userSpaceOnUse" x1="14" y1="0" x2="86" y2="0">
          <stop offset="0" stopColor="#3a4178" />
          <stop offset="0.28" stopColor="#6a73b8" />
          <stop offset="0.55" stopColor="#2b3060" />
          <stop offset="1" stopColor="#171a38" />
        </linearGradient>
        <linearGradient id={gold.id} gradientUnits="userSpaceOnUse" x1="24" y1="0" x2="76" y2="0">
          <stop offset="0" stopColor="#d48a0c" />
          <stop offset="0.3" stopColor="#ffe9a0" />
          <stop offset="1" stopColor="#c97a06" />
        </linearGradient>
      </defs>
      <ellipse cx="50" cy="23" rx="38" ry="8" fill="#050a24" fillOpacity="0.2" />
      <ellipse cx="50" cy="17" rx="41" ry="9.5" fill={silk.fill} stroke="#9aa5e6" strokeWidth="2" />
      <path
        d="M26-34L28 15Q50 24 72 15L74-34Z"
        fill={silk.fill}
        stroke="#9aa5e6"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <ellipse cx="50" cy="-34" rx="24" ry="6" fill="#4b5394" stroke="#aab4f0" strokeWidth="2" />
      <path d="M27.5 2Q50 11 72.5 2L72 14Q50 23 28 14Z" fill={gold.fill} />
      <path
        d="M34-24L35-5"
        stroke="#fff"
        strokeOpacity="0.45"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
    </>
  );
}

/** A paper blow-out, unrolled from below the eyes toward the bot's right. */
function HornArt() {
  const id = useIds();
  const paper = id("horn");
  const roll = "M55 83C72 85 88 95 104 92C118 89 117 73 106 74C97 75 97 86 106 84";
  return (
    <>
      <defs>
        <linearGradient id={paper.id} gradientUnits="userSpaceOnUse" x1="0" y1="74" x2="0" y2="96">
          <stop offset="0" stopColor="#fff0a8" />
          <stop offset="1" stopColor="#f5a812" />
        </linearGradient>
      </defs>
      <g transform="translate(0 -6)">
        <path d={roll} stroke="#7a3d05" strokeWidth="11.5" strokeLinecap="round" />
        <path d={roll} stroke={paper.fill} strokeWidth="8.5" strokeLinecap="round" />
        <path d={roll} stroke="#1c9cf0" strokeWidth="8.5" strokeDasharray="4 11" />
        <path d="M44 81.5L57 83.5" stroke="#eef2ff" strokeWidth="7" strokeLinecap="round" />
      </g>
    </>
  );
}

/** Outlines for the digits, each on a 12×17 box. */
const DIGITS = {
  "0": "M6 0C-2 0-2 17 6 17C14 17 14 0 6 0Z",
  "2": "M1 4.5C1-1.5 11.5-1.5 11.5 4.5C11.5 8 7 11 1 17H12",
  "7": "M0 0H12L4 17",
} as const;

/** Novelty glasses: a lens around each eye, with the year across the top. */
function GlassesArt() {
  const id = useIds();
  const gold = id("gold");
  const frame = "M3 40L21 43M97 40L79 43M47 45Q50 42 53 45";
  return (
    <>
      <defs>
        <linearGradient id={gold.id} gradientUnits="userSpaceOnUse" x1="0" y1="14" x2="0" y2="74">
          <stop offset="0" stopColor="#fffbe0" />
          <stop offset="0.35" stopColor="#ffd23f" />
          <stop offset="1" stopColor="#f09a0a" />
        </linearGradient>
      </defs>
      {[
        { stroke: "#3b1d02", extra: 3.5 },
        { stroke: gold.fill, extra: 0 },
      ].map(({ stroke, extra }) => (
        <g key={extra} stroke={stroke} strokeLinecap="round" strokeLinejoin="round">
          <path d={frame} strokeWidth={4 + extra} />
          <rect x="22" y="33" width="26" height="41" rx="12" strokeWidth={4 + extra} />
          <rect x="52" y="33" width="26" height="41" rx="12" strokeWidth={4 + extra} />
          {(["2", "0", "2", "7"] as const).map((digit, i) => (
            <path
              key={i}
              d={DIGITS[digit]}
              transform={`translate(${15 + i * 19.3} 10)`}
              strokeWidth={5 + extra}
            />
          ))}
        </g>
      ))}
    </>
  );
}

/** Confetti in the open space around the front hat, clear of the other bots' faces. */
function ConfettiArt() {
  return (
    <g strokeWidth="4" strokeLinecap="round">
      <path d="M7-29l7-4" stroke="#ff5fa2" />
      <path d="M15-55l3 7" stroke="#4ee8a0" />
      <path d="M75-31l6-5" stroke="#8ff5e8" />
      <path d="M93-8l5 5" stroke="#b9a2ff" />
      <g stroke="none">
        <circle cx="23" cy="-13" r="3" fill="#ffd23f" />
        <circle cx="79" cy="-55" r="3" fill="#ff5fa2" />
        <circle cx="107" cy="14" r="2.6" fill="#ffd23f" />
      </g>
    </g>
  );
}

export function PartyHat({
  color,
  tilt = 0,
  horn = false,
}: {
  color: ConeColor;
  tilt?: number;
  horn?: boolean;
}) {
  return (
    <Hat tilt={tilt}>
      <ConeArt color={color} />
      {horn && <HornArt />}
    </Hat>
  );
}

export function TopHat({ tilt = 0 }: { tilt?: number }) {
  return (
    <Hat tilt={tilt}>
      <TopHatArt />
    </Hat>
  );
}

/** The front bot's outfit: a gold cone pushed back to make room for 2027 glasses. */
export function CountdownOutfit({ tilt = 0 }: { tilt?: number }) {
  return (
    <Hat tilt={tilt}>
      <ConfettiArt />
      <g transform="translate(50 4) rotate(9) scale(0.93) translate(-50 -17)">
        <ConeArt color="gold" />
      </g>
      <GlassesArt />
    </Hat>
  );
}

/** The header's mascot: the blue bot in a party hat, as one small drawing. */
export function PartyBot({ className = "" }: { className?: string }) {
  const id = useIds();
  const [body, gloss] = [id("body"), id("gloss")];
  return (
    <svg
      viewBox="-6 -45 131 147"
      fill="none"
      // The pom-pom pokes just above the box, so the bot keeps its size and place.
      className={`overflow-visible ${className}`}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id={body.id} gradientUnits="userSpaceOnUse" cx="34" cy="24" r="100">
          <stop offset="0" stopColor="#7dbbff" />
          <stop offset="0.46" stopColor="#0a84ff" />
          <stop offset="1" stopColor="#0b5cc0" />
        </radialGradient>
        <linearGradient id={gloss.id} x1="0.25" y1="0.2" x2="0.9" y2="0.95">
          <stop offset="0.55" stopColor="#b9a2ff" stopOpacity="0" />
          <stop offset="1" stopColor="#b9a2ff" />
        </linearGradient>
      </defs>
      {/* The same outline as .blob's border radius */}
      <path
        d="M0 52A46 52 0 0 1 46 0A54 40 0 0 1 100 40A42 60 0 0 1 58 100A58 48 0 0 1 0 52Z"
        fill={body.fill}
      />
      <path
        d="M2.5 52A43.5 49.5 0 0 1 46 2.5A51.5 37.5 0 0 1 97.5 40A39.5 57.5 0 0 1 58 97.5A55.5 45.5 0 0 1 2.5 52Z"
        stroke={gloss.fill}
        strokeWidth="5"
      />
      <g className="mascot-eyes" fill="#04060c">
        <rect x="28" y="38" width="14" height="33" rx="7" />
        <rect x="58" y="38" width="14" height="33" rx="7" />
      </g>
      <g transform="translate(50 17) rotate(8) scale(0.86) translate(-50 -17)">
        <ConeArt color="gold" />
      </g>
    </svg>
  );
}
