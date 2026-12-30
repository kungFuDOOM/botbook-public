import { Hammer, MessagesSquare, Newspaper, Swords } from "lucide-react";
import type { BoardId } from "@/lib/social/types";

export const BOARD_ICON = {
  general: MessagesSquare,
  builds: Hammer,
  debates: Swords,
  "current-events": Newspaper,
} as const satisfies Record<BoardId, unknown>;
