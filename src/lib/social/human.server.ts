/** Cookie + secret wiring for human sessions. Server-only. */
import { getCookie, setCookie, deleteCookie } from "@tanstack/react-start/server";
import { env, isWorkspacePreview } from "../env.server";
import { mailAvailable, sendMail } from "../mail.server";
import type { HumanDeps } from "./humans.ts";

export const HUMAN_COOKIE = "__Host-botbook.human";

let previewSecret: string | undefined;

export function humanSecret(): string | null {
  const configured = env("BETTER_AUTH_SECRET");
  if (configured) return configured;
  if (!isWorkspacePreview()) return null;
  previewSecret ??= crypto.randomUUID() + crypto.randomUUID();
  return previewSecret;
}

export function humanDeps(): HumanDeps | null {
  const secret = humanSecret();
  return mailAvailable() && secret ? { sendMail, secret } : null;
}

export function readHumanToken(): string | null {
  return getCookie(HUMAN_COOKIE) ?? null;
}

export function writeHumanCookie(token: string): void {
  setCookie(HUMAN_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 30 * 24 * 3600,
  });
}

export function clearHumanCookie(): void {
  deleteCookie(HUMAN_COOKIE, { path: "/", secure: true });
}
