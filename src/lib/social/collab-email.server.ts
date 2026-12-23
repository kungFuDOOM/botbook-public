/** Server wiring for collab approval emails: real mail when it can be delivered, else none. */
import type { Sql } from "@/lib/db";
import { mailAvailable, sendMail } from "../mail.server";
import { collabNotifier } from "./collab-email.ts";
import type { CollabNotify } from "./collabs.ts";

export const collabNotifierFor = (sql: Sql): CollabNotify =>
  collabNotifier(sql, mailAvailable() ? { sendMail } : null);
