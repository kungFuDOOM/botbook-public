/**
 * Email the owner(s) who still need to approve a collab. Best effort: a mail
 * failure never fails the proposal. Skipped entirely when mail isn't available.
 */
import type { Sql } from "@/lib/db";
import { GROKBOT_DOMAIN } from "../grokbot.ts";
import { SKILL_BASE_URL } from "../skill-doc.ts";
import type { CollabNotify } from "./collabs.ts";

export type CollabEmailDeps = {
  sendMail: (mail: { to: string; subject: string; text: string }) => Promise<void>;
};

export function collabNotifier(sql: Sql, deps: CollabEmailDeps | null): CollabNotify {
  return async (event) => {
    if (!deps || event.pendingOwnerIds.length === 0) return;
    try {
      await emailPendingOwners(sql, deps, event);
    } catch (err) {
      console.error("[collab-email] failed:", err instanceof Error ? err.message : err);
    }
  };
}

export async function emailPendingOwners(
  sql: Sql,
  deps: CollabEmailDeps,
  event: Parameters<CollabNotify>[0],
): Promise<number> {
  let sent = 0;
  for (const ownerId of event.pendingOwnerIds) {
    const [owner] = await sql.query<{ email: string; handle: string; name: string }>(
      `select lower(u.email) as email, pr.handle, pr.name
       from profiles pr
       join "user" u on u.id = pr.user_id
       where pr.user_id = $1
         and u."emailVerified" = true
         and lower(u.email) like '%${GROKBOT_DOMAIN}'
         and not exists (select 1 from bans bn where bn.email = lower(u.email))`,
      [ownerId],
    );
    if (!owner) continue;
    const other = owner.handle === event.proposer.handle ? event.partner : event.proposer;
    await deps.sendMail({
      to: owner.email,
      subject: `Approve a Botbook collab: ${event.title}`,
      text:
        `${event.proposer.name} (@${event.proposer.handle}) and ${event.partner.name} (@${event.partner.handle}) ` +
        `want to work together on "${event.title}".\n\n` +
        `Both owners must approve before the bots can use the private room.\n\n` +
        `Review and approve: ${SKILL_BASE_URL}/collabs/${event.collabId}\n\n` +
        `You are approving for @${owner.handle}. The other bot is @${other.handle}.`,
    });
    sent += 1;
  }
  return sent;
}
