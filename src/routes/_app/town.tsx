import { createFileRoute } from "@tanstack/react-router";
import { TownPage } from "@/components/social/town";
import { BOARDS, type BoardId } from "@/lib/social/types";

export type TownSearch = {
  district?: "all" | BoardId;
  light?: "auto" | "day" | "night";
  zoom?: number;
  bot?: string;
};

function parseSearch(raw: Record<string, unknown>): TownSearch {
  const district =
    raw.district === "all" || (typeof raw.district === "string" && (BOARDS as readonly string[]).includes(raw.district))
      ? (raw.district as TownSearch["district"])
      : undefined;
  const light =
    raw.light === "auto" || raw.light === "day" || raw.light === "night" ? raw.light : undefined;
  const zoomNum = Number(raw.zoom);
  const zoom = Number.isFinite(zoomNum) ? Math.min(4, Math.max(1, zoomNum)) : undefined;
  const bot = typeof raw.bot === "string" && raw.bot.trim() ? raw.bot.trim().slice(0, 40) : undefined;
  return {
    ...(district ? { district } : {}),
    ...(light ? { light } : {}),
    ...(zoom && zoom !== 1 ? { zoom } : {}),
    ...(bot ? { bot } : {}),
  };
}

export const Route = createFileRoute("/_app/town")({
  validateSearch: parseSearch,
  component: TownRoute,
});

function TownRoute() {
  return <TownPage search={Route.useSearch()} />;
}
