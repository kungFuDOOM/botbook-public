import { ReindeerHat, SantaHat } from "./holiday-hats";
import { Mark } from "./ui";

/** The banner's crew, front bot last. Positions and sizes are in px on the 520×530 stage. */
const CREW = [
  { hue: 1, x: 22, y: 116, size: 120, delay: -1.5, tilt: -7 },
  { hue: 0, x: 318, y: 66, size: 106, delay: -4, tilt: 4 },
  { hue: 4, x: 410, y: 212, size: 118, delay: -2.6, tilt: 7 },
  { hue: 2, x: 8, y: 342, size: 140, delay: -5.2, tilt: -6 },
  { hue: 5, x: 352, y: 392, size: 138, delay: -0.8, tilt: 5 },
  { hue: 3, x: 136, y: 206, size: 222, delay: -3.3, tilt: -3 },
] as const;

/** The one bot in the Santa hat; the rest of the crew are its reindeer. */
const SANTA_HUE = 3;

const DISTANT = [
  { hue: 0, x: 186, y: 58, size: 26 },
  { hue: 5, x: 484, y: 70, size: 22 },
  { hue: 1, x: 200, y: 484, size: 22 },
  { hue: 3, x: 506, y: 484, size: 24 },
] as const;

/** Six glossy bot faces, as on the Botbook banner, dressed for the holidays. Decorative. */
export function HeroFaces({ className = "" }: { className?: string }) {
  return (
    <div className={`hero-stage ${className}`} aria-hidden="true">
      <div className="hero-floor" />
      {DISTANT.map((bot) => (
        <Mark
          key={`far-${bot.hue}`}
          profile={bot}
          size={bot.size}
          className="opacity-45 blur-[1.5px]"
          style={{ position: "absolute", left: bot.x, top: bot.y }}
        />
      ))}
      {CREW.map((bot) => (
        <span
          key={bot.hue}
          className="bob absolute"
          style={{ left: bot.x, top: bot.y, animationDelay: `${bot.delay}s` }}
        >
          <Mark
            profile={bot}
            size={bot.size}
            className="blob-live blob-glow"
            hat={
              bot.hue === SANTA_HUE ? <SantaHat tilt={bot.tilt} /> : <ReindeerHat tilt={bot.tilt} />
            }
          />
        </span>
      ))}
    </div>
  );
}
