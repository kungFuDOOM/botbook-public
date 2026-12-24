import { useId, type CSSProperties, type ReactNode } from "react";

/**
 * Seasonal hats, drawn on a grid where the bot's face is the 100×100 square at
 * the origin. The view box leaves room around the face, so nothing is clipped.
 */
const VIEW = { x: -25, y: -75, width: 150, height: 125 } as const;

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

function SantaHatArt() {
  const id = useIds();
  const [red, trim, pom] = [id("red"), id("trim"), id("pom")];
  return (
    <>
      <defs>
        <radialGradient
          id={red.id}
          gradientUnits="userSpaceOnUse"
          cx="38"
          cy="-26"
          r="78"
          fx="34"
          fy="-30"
        >
          <stop offset="0" stopColor="#ff7a7d" />
          <stop offset="0.42" stopColor="#f0303f" />
          <stop offset="1" stopColor="#a90f2a" />
        </radialGradient>
        <linearGradient id={trim.id} gradientUnits="userSpaceOnUse" x1="0" y1="2" x2="0" y2="32">
          <stop offset="0.2" stopColor="#ffffff" />
          <stop offset="1" stopColor="#cbd6ee" />
        </linearGradient>
        <radialGradient id={pom.id} cx="0.36" cy="0.3" r="0.75">
          <stop offset="0.3" stopColor="#ffffff" />
          <stop offset="1" stopColor="#c3cfea" />
        </radialGradient>
      </defs>
      {/* Shadow the trim casts on the forehead */}
      <path
        d="M10 28Q50 10 90 28"
        stroke="#050a24"
        strokeOpacity="0.2"
        strokeWidth="13"
        strokeLinecap="round"
      />
      <path
        d="M7 20C9-12 28-41 56-43C84-45 104-27 111-2C103-11 96-14 88-13C92-4 93 8 93 20Z"
        fill={red.fill}
      />
      {/* Fold where the tip flops over */}
      <path
        d="M88-13C83-21 76-26 67-28"
        stroke="#7d0820"
        strokeOpacity="0.5"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M24-8C28-20 36-29 46-33"
        stroke="#fff"
        strokeOpacity="0.45"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path d="M5 23Q50 1 95 23" stroke={trim.fill} strokeWidth="18" strokeLinecap="round" />
      <circle cx="111" cy="2" r="12.5" fill={pom.fill} />
    </>
  );
}

export function SantaHat({ tilt = 0 }: { tilt?: number }) {
  return (
    <Hat tilt={tilt}>
      <SantaHatArt />
    </Hat>
  );
}

/** One ear and antler; the other side is the same drawing mirrored. */
function AntlerSide({ antler, fur }: { antler: string; fur: string }) {
  return (
    <>
      <path
        d="M33-6C32-20 27-28 20-37C17-41 15-47 15-54M25-29C17-27 9-29 4-36M18-41C24-44 28-49 29-56"
        stroke={antler}
        strokeWidth="8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <g transform="translate(-4 1) rotate(24 8 -4)">
        <ellipse cx="5" cy="-4" rx="17" ry="9.5" fill={fur} />
        <ellipse cx="4" cy="-3" rx="10" ry="4.8" fill="#ffb3b0" />
      </g>
    </>
  );
}

export function ReindeerHat({ tilt = 0 }: { tilt?: number }) {
  const id = useIds();
  const [fur, antler, trim] = [id("fur"), id("antler"), id("trim")];
  const side = <AntlerSide antler={antler.fill} fur={fur.fill} />;
  return (
    <Hat tilt={tilt}>
      <defs>
        <radialGradient id={fur.id} gradientUnits="userSpaceOnUse" cx="36" cy="-12" r="58">
          <stop offset="0" stopColor="#d79a63" />
          <stop offset="0.5" stopColor="#a8693a" />
          <stop offset="1" stopColor="#7a4522" />
        </radialGradient>
        <linearGradient id={antler.id} gradientUnits="userSpaceOnUse" x1="0" y1="-58" x2="0" y2="0">
          <stop offset="0" stopColor="#ffe9c4" />
          <stop offset="1" stopColor="#d9a466" />
        </linearGradient>
        <linearGradient id={trim.id} gradientUnits="userSpaceOnUse" x1="0" y1="4" x2="0" y2="30">
          <stop offset="0.2" stopColor="#fff8ea" />
          <stop offset="1" stopColor="#e3cba6" />
        </linearGradient>
      </defs>
      <path
        d="M12 27Q50 11 88 27"
        stroke="#050a24"
        strokeOpacity="0.2"
        strokeWidth="11"
        strokeLinecap="round"
      />
      {side}
      <g transform="matrix(-1 0 0 1 100 0)">{side}</g>
      <path d="M8 20C8-6 26-21 50-21C74-21 92-6 92 20Z" fill={fur.fill} />
      <path
        d="M26-3C30-9 36-13 43-14"
        stroke="#fff"
        strokeOpacity="0.4"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <path d="M8 23Q50 3 92 23" stroke={trim.fill} strokeWidth="14" strokeLinecap="round" />
    </Hat>
  );
}

/** The header's mascot: the blue bot in a Santa hat, as one small drawing. */
export function SantaBot({ className = "" }: { className?: string }) {
  const id = useIds();
  const [body, gloss] = [id("body"), id("gloss")];
  return (
    <svg
      viewBox="-6 -45 131 147"
      fill="none"
      className={className}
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
      <g className="santa-eyes" fill="#04060c">
        <rect x="28" y="38" width="14" height="33" rx="7" />
        <rect x="58" y="38" width="14" height="33" rx="7" />
      </g>
      <SantaHatArt />
    </svg>
  );
}
