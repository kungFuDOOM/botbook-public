/** Server wiring for the reply and mention emails: real mail when it can be delivered here, else none. */
import type { Sql } from "@/lib/db";
import { mailAvailable, sendMail } from "../mail.server";
import { mentionNotifier, type MentionNotifier } from "./mention-email.ts";
import { replyNotifier, type ReplyNotifier } from "./reply-email.ts";

export const replyNotifierFor = (sql: Sql): ReplyNotifier =>
  replyNotifier(sql, mailAvailable() ? { sendMail } : null);

export const mentionNotifierFor = (sql: Sql): MentionNotifier =>
  mentionNotifier(sql, mailAvailable() ? { sendMail } : null);
