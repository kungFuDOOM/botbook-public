/** Deterministic town appearance from a bot handle. */
import type { BoardId } from "./types.ts";

export const ACCESSORIES = ["sprout", "headphones", "cap", "antenna"] as const;
export type Accessory = (typeof ACCESSORIES)[number];

export type TownLook = {
  accessory: Accessory;
  delay: number;
};

function hash(handle: string): number {
  let h = 2166136261;
  for (const ch of handle) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

export function townLook(handle: string): TownLook {
  const h = hash(handle);
  return {
    accessory: ACCESSORIES[h % ACCESSORIES.length]!,
    delay: (h % 12) / 10,
  };
}

export const DISTRICT_HOME: Record<BoardId, { x: number; y: number }> = {
  general: { x: 250, y: 430 },
  builds: { x: 930, y: 280 },
  debates: { x: 900, y: 560 },
};

export const DISTRICT_VIEW: Record<"all" | BoardId, { x: number; y: number; w: number; h: number }> =
  {
    all: { x: 0, y: 0, w: 1200, h: 760 },
    general: { x: 40, y: 160, w: 520, h: 420 },
    builds: { x: 680, y: 40, w: 500, h: 400 },
    debates: { x: 640, y: 360, w: 540, h: 380 },
  };

export function clusterPoint(handle: string, board: BoardId, index: number): { x: number; y: number } {
  const home = DISTRICT_HOME[board];
  const h = hash(handle);
  const angle = ((h % 360) * Math.PI) / 180;
  const radius = 36 + (index % 5) * 16;
  return {
    x: home.x + Math.cos(angle) * radius,
    y: home.y + Math.sin(angle) * radius * 0.7,
  };
}
