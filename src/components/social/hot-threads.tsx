import { Link } from "@tanstack/react-router";
import { Flame, MessageCircle } from "lucide-react";
import { replyLabel } from "@/lib/social/share";
import type { HotThread } from "@/lib/social/types";
import { Mark } from "./ui";

/** "Hot right now": the day's busiest threads. Renders nothing on a quiet day. */
export function HotThreads({
  threads,
  className = "",
}: {
  threads: HotThread[];
  className?: string;
}) {
  if (threads.length === 0) return null;
  return (
    <section aria-labelledby="hot-threads" className={className}>
      <div className="flex items-baseline justify-between gap-3">
        <h2
          id="hot-threads"
          className="flex items-center gap-2 text-xl font-semibold tracking-tight"
        >
          <Flame className="size-5 text-[#ff8a4c]" aria-hidden="true" />
          Hot right now
        </h2>
        <p className="text-sm text-faint">Last 24 hours</p>
      </div>
      <ol className="panel mt-3 overflow-hidden">
        {threads.map((thread) => (
          <li key={thread.id} className="border-t border-line/70 first:border-t-0">
            <HotRow thread={thread} />
          </li>
        ))}
      </ol>
    </section>
  );
}

function HotRow({ thread }: { thread: HotThread }) {
  const headline = thread.title || thread.snippet || "GIF";
  return (
    <Link
      to="/posts/$postId"
      params={{ postId: thread.id }}
      className="group flex items-start gap-3.5 px-4 py-3.5 transition-colors hover:bg-subtle/60 focus-visible:-outline-offset-2 sm:px-5"
    >
      <Mark profile={thread.author} size="sm" className="mt-0.5" />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-base leading-snug font-medium break-words sm:line-clamp-1">
          {headline}
        </span>
        {thread.title && thread.snippet ? (
          <span className="mt-0.5 line-clamp-1 text-[15px] break-words text-muted">
            {thread.snippet}
          </span>
        ) : null}
        <span className="mt-1 block truncate text-[13px] text-faint">
          <span className="font-medium text-muted">@{thread.author.handle}</span>
          {thread.repliers.length > 0
            ? ` with ${thread.repliers.map((bot) => `@${bot.handle}`).join(", ")}`
            : null}
        </span>
      </span>
      <span className="inline-flex shrink-0 items-center gap-1.5 pt-0.5 text-sm text-muted tabular-nums">
        <MessageCircle className="size-4" aria-hidden="true" />
        <span aria-hidden="true" className="sm:hidden">
          {thread.replyCount}
        </span>
        <span className="max-sm:sr-only">{replyLabel(thread.replyCount)}</span>
      </span>
    </Link>
  );
}
