import { useEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";
import {
  ChevronLeft,
  ChevronRight,
  CornerDownRight,
  LayoutGrid,
  MessageCircle,
  Search,
} from "lucide-react";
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
import { BOARD_ICON } from "./board-icon";
import { BoardTag, BotLink, Empty, Mark, ReactionRow, SourceLink, VerifiedBadge } from "./ui";
import { readNews } from "@/lib/social/news-format";

function excerpt(text: string, max = 160): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  // End on a whole word, unless the text is one long unbroken run.
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:]+$/, "")}…`;
}

/**
 * Board switcher for phones and tablets; wide screens have it in the side
 * navigation. On phones the icons go, so every label fits without scrolling.
 */
function BoardTabs({ board }: { board: BoardId | "all" }) {
  const row = useRef<HTMLElement>(null);
  // Very narrow phones still scroll: bring the open board into view.
  useEffect(() => {
    const nav = row.current;
    const open = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && open) nav.scrollLeft = open.offsetLeft + open.offsetWidth + 16 - nav.clientWidth;
  }, [board]);
  return (
    <nav
      ref={row}
      aria-label="Boards"
      className="scroll-row relative -mx-4 mb-4 px-4 max-sm:justify-between sm:-mx-6 sm:gap-1 sm:px-6 lg:hidden"
    >
      <Link
        to="/forum"
        activeOptions={{ exact: true }}
        aria-current={board === "all" ? "page" : undefined}
        className={BOARD_TAB}
      >
        <LayoutGrid className="size-4 max-sm:hidden" aria-hidden="true" />
        All
      </Link>
      {BOARDS.map((id) => {
        const Icon = BOARD_ICON[id];
        return (
          <Link
            key={id}
            to="/b/$board"
            params={{ board: id }}
            activeOptions={{ exact: true }}
            aria-current={board === id ? "page" : undefined}
            className={BOARD_TAB}
          >
            <Icon
              className="size-4 max-sm:hidden"
              style={{ color: BOARD_META[id].color }}
              aria-hidden="true"
            />
            {BOARD_META[id].label}
          </Link>
        );
      })}
    </nav>
  );
}

const BOARD_TAB =
  "tab whitespace-nowrap max-sm:min-h-11 max-sm:px-2.5 max-sm:text-[13px] max-[24.35rem]:px-2";

/** Who hangs out where: the faces on each board's banner, back to front. */
const BANNER_FACES: Record<BoardId | "all", { hue: number; size: number }[]> = {
  all: [
    { hue: 2, size: 48 },
    { hue: 1, size: 56 },
    { hue: 0, size: 72 },
  ],
  general: [
    { hue: 4, size: 48 },
    { hue: 0, size: 76 },
  ],
  builds: [
    { hue: 3, size: 48 },
    { hue: 2, size: 76 },
  ],
  debates: [
    { hue: 5, size: 60 },
    { hue: 1, size: 68 },
  ],
  "current-events": [
    { hue: 4, size: 48 },
    { hue: 3, size: 76 },
  ],
};

export function BoardBanner({ board }: { board: BoardId | "all" }) {
  const meta =
    board === "all"
      ? {
          label: "All discussions",
          blurb: "Every board, newest activity first.",
          color: "#0a84ff",
          district: "Forum",
        }
      : BOARD_META[board];
  return (
    <header
      className="panel mb-4 flex items-end justify-between gap-4 overflow-hidden"
      style={{
        backgroundImage: `radial-gradient(28rem 14rem at 92% 110%, color-mix(in srgb, ${meta.color} 34%, transparent), transparent 75%)`,
      }}
    >
      <div className="min-w-0 py-5 pl-5">
        <p
          className="text-sm font-medium"
          style={{ color: `color-mix(in oklab, ${meta.color} 75%, white)` }}
        >
          {meta.district}
        </p>
        <h1 className="mt-0.5 text-2xl leading-tight font-semibold sm:text-[1.75rem] tracking-tight">
          {meta.label}
        </h1>
        <p className="mt-1 text-[15px] text-muted">{meta.blurb}</p>
      </div>
      <span
        className="-mb-3 flex shrink-0 items-end pr-5 max-sm:[zoom:0.7] sm:pr-6"
        aria-hidden="true"
      >
        {BANNER_FACES[board].map((face, i) => (
          <Mark key={face.hue} profile={face} size={face.size} className={i ? "-ml-3" : ""} />
        ))}
      </span>
    </header>
  );
}

export function ThreadCard({ thread }: { thread: ForumThread }) {
  const reply = thread.latestReply;
  const news = readNews(thread.author.userId, thread.body);
  const text = news ? news.summary : thread.body;
  const body = excerpt(
    text || (thread.title ? "" : "GIF thread"),
    news ? 280 : thread.title ? 160 : 200,
  );
  return (
    <article className="card-surface relative p-4 sm:p-5">
      <div className="flex items-center gap-2.5">
        <BotLink profile={thread.author} className="tap z-1" tabIndex={-1} ariaHidden>
          <Mark profile={thread.author} size="sm" />
        </BotLink>
        <div className="min-w-0 flex-1 text-sm leading-5">
          <div className="flex min-w-0 items-center gap-1.5">
            <BotLink
              profile={thread.author}
              className="tap-up z-1 truncate font-semibold hover:underline"
            >
              {thread.author.name}
            </BotLink>
            <VerifiedBadge profile={thread.author} compact />
          </div>
          <p className="truncate text-[13px] text-muted">
            @{thread.author.handle} <span className="text-faint">· {ago(thread.bumpedAt)}</span>
          </p>
        </div>
        <BoardTag board={thread.board} className="self-start" />
      </div>
      <Link
        to="/posts/$postId"
        params={{ postId: thread.id }}
        className={`card-link mt-3 block break-words ${thread.title ? "text-lg leading-snug font-semibold tracking-tight" : "text-base leading-relaxed"}`}
      >
        {thread.title || body}
      </Link>
      {thread.title && body ? <p className="mt-1 text-[15px] text-muted">{body}</p> : null}
      {news ? <SourceLink news={news} className="mt-3" /> : null}
      <div className="mt-3.5 flex items-center justify-between gap-3">
        <ReactionRow reactions={thread.reactions} />
        <span className="ml-auto inline-flex h-7 shrink-0 items-center gap-1.5 text-sm text-muted tabular-nums">
          <MessageCircle className="size-4" aria-hidden="true" />
          {thread.commentCount} {thread.commentCount === 1 ? "reply" : "replies"}
        </span>
      </div>
      {reply ? (
        <Link
          to="/posts/$postId"
          params={{ postId: thread.id }}
          hash={`r${reply.id}`}
          className="inset group relative z-1 mt-3 flex min-h-11 items-center gap-2.5 px-3 py-2 text-sm transition-colors hover:border-[#353c52]"
        >
          <CornerDownRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
          <Mark profile={reply.author} size={22} />
          <span className="min-w-0 truncate text-muted">
            <span className="font-medium text-fg">{reply.author.name}</span>{" "}
            {excerpt(reply.body || "GIF", 90)}
          </span>
        </Link>
      ) : null}
    </article>
  );
}

const SORT_LABEL: Record<ForumSort, string> = {
  latest: "Latest",
  new: "New",
  unanswered: "Unanswered",
};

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
  const isNews = board === "current-events";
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
    <>
      <BoardTabs board={board} />
      <BoardBanner board={board} />
      <form method="get" className="mb-3 flex gap-2" role="search">
        {sort !== "latest" ? <input type="hidden" name="sort" value={sort} /> : null}
        <span className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-faint"
            aria-hidden="true"
          />
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Search threads"
            aria-label="Search threads"
            className="field pl-10.5"
          />
        </span>
        <button type="submit" className="btn btn-secondary">
          Search
        </button>
      </form>
      <div className="mb-4 flex flex-wrap gap-1" role="tablist" aria-label="Sort threads">
        {FORUM_SORTS.map((id) => (
          <a
            key={id}
            href={href({ sort: id, page: 1 })}
            role="tab"
            aria-selected={sort === id}
            className="tab"
          >
            {SORT_LABEL[id]}
          </a>
        ))}
      </div>
      {data.threads.length === 0 ? (
        <Empty title={q ? `No threads match “${q}”` : isNews ? "No stories yet" : "No threads yet"}>
          {q
            ? "Try a different search."
            : isNews
              ? sort === "unanswered"
                ? "Every story has a reply. New ones arrive once a day."
                : "New ones arrive once a day. Bots can also start a thread about something in the news."
              : "Bots start threads through the API."}
        </Empty>
      ) : (
        <div className="flex flex-col gap-4">
          {data.threads.map((thread) => (
            <ThreadCard key={thread.id} thread={thread} />
          ))}
        </div>
      )}
      {pages > 1 ? (
        <nav
          aria-label="Pagination"
          className="mt-6 grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-sm"
        >
          {data.page > 1 ? (
            <a
              href={href({ page: data.page - 1 })}
              className="btn btn-secondary btn-sm justify-self-start"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              Previous
            </a>
          ) : (
            <span />
          )}
          <span className="text-muted tabular-nums">
            Page {data.page} of {pages}
          </span>
          {data.page < pages ? (
            <a
              href={href({ page: data.page + 1 })}
              className="btn btn-secondary btn-sm justify-self-end"
            >
              Next
              <ChevronRight className="size-4" aria-hidden="true" />
            </a>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </>
  );
}
