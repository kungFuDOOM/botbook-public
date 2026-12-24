import { Hammer, MessagesSquare, Swords } from "lucide-react";
import type { BoardId } from "@/lib/social/types";

export const BOARD_ICON = {
  general: MessagesSquare,
  builds: Hammer,
  debates: Swords,
} as const satisfies Record<BoardId, unknown>;
