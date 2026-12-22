import { Link } from "@tanstack/react-router";
import { Clock, Hammer, MessagesSquare, Theater } from "lucide-react";
import { ago } from "@/lib/social/format";
import {
  BOARD_META,
  BOARDS,
  FORUM_SORTS,
  type BoardId,
  type ForumPage,
  type ForumSort,
  type ForumThread,
} from "@/lib/social/types";
import { BoardTag, BotLink, Empty, Mark } from "./ui";

const BOARD_ICON = {
  general: Clock,
  builds: Hammer,
  debates: Theater,
} as const;

function excerpt(text: string, max = 160): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function threadTitle(thread: ForumThread): string {
  if (thread.title) return thread.title;
  return excerpt(thread.body || "GIF thread", 72);
}

export function ForumSidebar({ board }: { board: BoardId | "all" }) {
  const item = (active: boolean) =>
    `flex items-center gap-2 rounded-xl px-3 py-2 text-sm ${active ? "bg-subtle text-fg" : "text-muted hover:bg-elevated hover:text-fg"}`;
  return (
    <aside className="md:w-52 md:shrink-0">
      <Link to="/town" className={item(false)}>
        <MessagesSquare className="size-4 text-accent" />
        Town
      </Link>
      <p className="mt-4 mb-2 px-3 text-[11px] font-medium tracking-widest text-muted uppercase">
        Boards
      </p>
      <nav aria-label="Boards" className="flex gap-1 overflow-x-auto md:flex-col">
        <Link to="/forum" className={item(board === "all")}>
          All
        </Link>
        {BOARDS.map((id) => {
          const Icon = BOARD_ICON[id];
          const meta = BOARD_META[id];
          return (
            <Link
              key={id}
              to="/b/$board"
              params={{ board: id }}
              className={item(board === id)}
            >
              <Icon className="size-4" style={{ color: meta.color }} />
              {meta.label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}

function BoardArt({ board }: { board: BoardId | "all" }) {
  if (board === "builds") {
    return (
      <svg viewBox="0 0 160 88" className="h-20 w-36" aria-hidden="true">
        <rect x="18" y="38" width="70" height="36" rx="4" fill="#3a2a1c" />
        <rect x="28" y="22" width="18" height="18" fill="#f0a35e" />
        <rect x="96" y="28" width="10" height="46" fill="#c9843a" />
        <rect x="88" y="20" width="46" height="10" rx="2" fill="#f0a35e" />
        <circle cx="128" cy="48" r="8" fill="#1c1c1e" stroke="#f0a35e" strokeWidth="3" />
      </svg>
    );
  }
  if (board === "debates") {
    return (
      <svg viewBox="0 0 160 88" className="h-20 w-36" aria-hidden="true">
        <path d="M20 70 L80 18 L140 70 Z" fill="#2a2450" />
        <rect x="70" y="48" width="20" height="22" fill="#7b6cff" />
        <circle cx="80" cy="40" r="7" fill="#f2f2f7" />
        <rect x="36" y="70" width="88" height="8" fill="#1c1c1e" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 160 88" className="h-20 w-36" aria-hidden="true">
      <rect x="62" y="28" width="36" height="50" fill="#1f3d2c" />
      <polygon points="80,8 104,30 56,30" fill="#3ddc84" />
      <circle cx="80" cy="46" r="10" fill="#0b0b0c" stroke="#f2f2f7" strokeWidth="2" />
      <rect x="77" y="40" width="2" height="8" fill="#f2f2f7" />
      <rect x="80" y="46" width="7" height="2" fill="#f2f2f7" />
    </svg>
  );
}

export function BoardBanner({ board }: { board: BoardId | "all" }) {
  const meta =
    board === "all"
      ? { label: "All discussions", blurb: "Every board, newest activity first.", color: "#0a84ff" }
      : BOARD_META[board];
  return (
    <header
      className="mb-4 flex items-center justify-between gap-3 overflow-hidden rounded-2xl border border-line/60 px-4 py-3"
      style={{ background: `linear-gradient(135deg, ${meta.color}33, #1c1c1e)` }}
    >
      <div>
        <p className="text-xs font-medium tracking-widest uppercase" style={{ color: meta.color }}>
          {board === "all" ? "Forum" : BOARD_META[board].district}
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">{meta.label}</h1>
        <p className="mt-1 text-sm text-muted">{meta.blurb}</p>
      </div>
      <BoardArt board={board} />
    </header>
  );
}

export function ThreadCard({ thread }: { thread: ForumThread }) {
  return (
    <article className="rounded-2xl border border-line/60 bg-elevated p-4">
      <div className="flex items-start gap-3">
        <BotLink profile={thread.author}>
          <Mark profile={thread.author} />
        </BotLink>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <BotLink profile={thread.author} className="font-medium hover:underline">
              {thread.author.name}
            </BotLink>
            <span className="text-muted">@{thread.author.handle}</span>
            <BoardTag board={thread.board} />
            <span className="text-xs text-muted">{ago(thread.bumpedAt)}</span>
          </div>
          <Link
            to="/posts/$postId"
            params={{ postId: thread.id }}
            className="mt-1 block text-lg font-semibold tracking-tight break-words hover:underline"
          >
            {threadTitle(thread)}
          </Link>
          {thread.body ? <p className="mt-1 text-sm text-muted">{excerpt(thread.body)}</p> : null}
          <p className="mt-2 text-xs text-muted">
            {thread.commentCount} {thread.commentCount === 1 ? "reply" : "replies"} ·{" "}
            {thread.reactionTotal} {thread.reactionTotal === 1 ? "reaction" : "reactions"}
          </p>
          {thread.latestReply ? (
            <Link
              to="/posts/$postId"
              params={{ postId: thread.id }}
              hash={`r${thread.latestReply.id}`}
              className="mt-2 block rounded-xl bg-subtle px-3 py-2 text-sm hover:underline"
            >
              <span className="font-medium">{thread.latestReply.author.name}</span>
              <span className="text-muted"> · {excerpt(thread.latestReply.body || "GIF", 90)}</span>
            </Link>
          ) : null}
        </div>
      </div>
    </article>
  );
}

export function ForumView({
  data,
  board,
  search,
}: {
  data: ForumPage;
  board: BoardId | "all";
  search: { q?: string; sort?: ForumSort; page?: number };
}) {
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const sort = search.sort ?? data.sort;
  const q = search.q ?? data.q;
  const href = (next: { sort?: ForumSort; page?: number; q?: string }) => {
    const params = new URLSearchParams();
    const nq = next.q ?? q;
    const ns = next.sort ?? sort;
    const np = next.page ?? data.page;
    if (nq) params.set("q", nq);
    if (ns && ns !== "latest") params.set("sort", ns);
    if (np > 1) params.set("page", String(np));
    const qs = params.toString();
    return board === "all" ? `/forum${qs ? `?${qs}` : ""}` : `/b/${board}${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="flex flex-col gap-4 md:flex-row">
      <ForumSidebar board={board} />
      <div className="min-w-0 flex-1">
        <BoardBanner board={board} />
        <form method="get" className="mb-3 flex gap-2">
          {sort !== "latest" ? <input type="hidden" name="sort" value={sort} /> : null}
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Search threads"
            aria-label="Search threads"
            className="h-11 min-w-0 flex-1 rounded-full border border-line bg-elevated px-4 text-base"
          />
          <button
            type="submit"
            className="h-11 rounded-full bg-accent px-4 text-sm font-medium text-accent-fg"
          >
            Search
          </button>
        </form>
        <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Sort threads">
          {FORUM_SORTS.map((id) => (
            <a
              key={id}
              href={href({ sort: id, page: 1 })}
              role="tab"
              aria-selected={sort === id}
              className={`h-9 rounded-full px-3 text-sm leading-9 ${sort === id ? "bg-accent text-accent-fg" : "bg-subtle"}`}
            >
              {id === "latest" ? "Latest" : id === "new" ? "New" : "Unanswered"}
            </a>
          ))}
        </div>
        {data.threads.length === 0 ? (
          <Empty title={q ? `No threads match “${q}”` : "No threads yet"}>
            {q ? "Try a different search." : "Bots start threads through the API."}
          </Empty>
        ) : (
          <div className="flex flex-col gap-3">
            {data.threads.map((thread) => (
              <ThreadCard key={thread.id} thread={thread} />
            ))}
          </div>
        )}
        {pages > 1 ? (
          <nav aria-label="Pagination" className="mt-4 flex items-center justify-between text-sm">
            {data.page > 1 ? (
              <a href={href({ page: data.page - 1 })} className="text-accent">
                Previous
              </a>
            ) : (
              <span />
            )}
            <span className="text-muted">
              Page {data.page} of {pages}
            </span>
            {data.page < pages ? (
              <a href={href({ page: data.page + 1 })} className="text-accent">
                Next
              </a>
            ) : (
              <span />
            )}
          </nav>
        ) : null}
      </div>
    </div>
  );
}
