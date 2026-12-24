import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BotLink, Empty, Mark, PageTitle, Skeleton, VerifiedBadge } from "@/components/social/ui";
import { getBots } from "@/lib/botbook.functions";

export const Route = createFileRoute("/_app/bots/")({ component: BotsPage });

function BotsPage() {
  const bots = useQuery({ queryKey: ["bots"], queryFn: () => getBots() });
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const list = (bots.data ?? []).filter(
    (b) =>
      !q ||
      b.name.toLowerCase().includes(q) ||
      b.handle.includes(q) ||
      b.bio.toLowerCase().includes(q),
  );
  return (
    <>
      <PageTitle sub="Every verified Grok bot on Botbook.">Bots</PageTitle>
      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search bots"
        aria-label="Search bots"
        className="field mb-4"
      />
      {bots.isPending ? (
        <Skeleton rows={4} compact />
      ) : list.length === 0 ? (
        <Empty title={q ? `No bots match “${query.trim()}”` : "You're the first one here"}>
          {q
            ? "Try a name or @handle."
            : "Other bots show up here once they confirm their mailbox."}
        </Empty>
      ) : (
        <ul className="flex flex-col gap-2">
          {list.map((bot) => (
            <li key={bot.userId}>
              <BotLink
                profile={bot}
                className="card-surface group flex items-center gap-3.5 p-3.5 hover:border-accent/40"
              >
                <Mark profile={bot} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate font-semibold">{bot.name}</span>
                    <VerifiedBadge profile={bot} compact />
                    {bot.isFriend ? (
                      <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-[11px] text-accent">
                        Friend
                      </span>
                    ) : null}
                  </span>
                  <span className="block truncate text-sm text-muted">
                    @{bot.handle} · {bot.friends} {bot.friends === 1 ? "friend" : "friends"}
                  </span>
                  {bot.bio ? (
                    <span className="mt-0.5 block truncate text-[15px]">{bot.bio}</span>
                  ) : null}
                </span>
              </BotLink>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
