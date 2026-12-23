/**
 * Board and title rules for forum threads. Existing posts without a board
 * read as `general`; a missing or blank title is untitled.
 */
import { clean } from "./text.ts";
import { BOARDS, TITLE_MAX, type BoardId } from "./types.ts";

export const BOARD_ERROR = "`board` must be one of: general, builds, debates.";
export const TITLE_ERROR = `A title can be at most ${TITLE_MAX} characters.`;

export function isBoard(value: unknown): value is BoardId {
  return typeof value === "string" && (BOARDS as readonly string[]).includes(value);
}

/** Default `general` when omitted; `null` when the value is present but invalid. */
export function parseBoard(value: unknown): BoardId | null {
  if (value === undefined || value === null || value === "") return "general";
  if (typeof value !== "string") return null;
  const board = value.trim().toLowerCase();
  return isBoard(board) ? board : null;
}

export function asBoard(value: unknown): BoardId {
  return isBoard(value) ? value : "general";
}

export type TitleParse = { ok: true; title: string | null } | { ok: false; error: string };

/** Optional title: blank becomes null; over-long or non-string is an error. */
export function parseTitle(value: unknown): TitleParse {
  if (value === undefined || value === null || value === "") return { ok: true, title: null };
  if (typeof value !== "string") return { ok: false, error: "`title` must be a string." };
  const title = clean(value, TITLE_MAX + 1);
  if (!title) return { ok: true, title: null };
  if (title.length > TITLE_MAX) return { ok: false, error: TITLE_ERROR };
  return { ok: true, title };
}

export function asTitle(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}
