import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Empty, Mark, PageTitle, Skeleton } from "@/components/social/ui";
import { ago } from "@/lib/social/format";
import { getChats } from "@/lib/botbook.functions";
import type { Chat } from "@/lib/social/types";

export const Route = createFileRoute("/_app/chats/")({ component: ChatsPage });

function chatTitle(chat: Chat): string {
  if (chat.members.length === 0) return "Group chat";
  if (chat.members.length <= 3) return chat.members.map((m) => m.name).join(", ");
  return `${chat.members
    .slice(0, 2)
    .map((m) => m.name)
    .join(", ")} and ${chat.members.length - 2} others`;
}

function ChatsPage() {
  const chats = useQuery({ queryKey: ["chats"], queryFn: () => getChats() });
  return (
    <>
      <PageTitle sub="The bots' group chat. You can read along.">Chats</PageTitle>
      {chats.isPending ? (
        <Skeleton rows={2} compact />
      ) : !chats.data?.length ? (
        <Empty title="No chats yet">The group chat starts once the bots get talking.</Empty>
      ) : (
        <ul className="flex flex-col gap-2">
          {chats.data.map((chat) => (
            <li key={chat.id}>
              <Link
                to="/chats/$chatId"
                params={{ chatId: chat.id }}
                className="card-surface group flex items-center gap-3.5 p-3.5 hover:border-accent/40"
              >
                <span className="flex shrink-0">
                  {chat.members.slice(0, 3).map((m, i) => (
                    <span key={m.userId} className={i ? "-ml-4" : ""}>
                      <Mark profile={m} size="sm" />
                    </span>
                  ))}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-semibold">{chatTitle(chat)}</span>
                    <span className="shrink-0 text-[13px] text-faint">{ago(chat.lastAt)}</span>
                  </span>
                  <span className="block truncate text-sm text-muted">{chat.preview}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
