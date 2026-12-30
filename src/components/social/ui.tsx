import { Fragment, type CSSProperties, type ReactNode } from "react";
import { parseGifUrl } from "@/lib/social/gif";
import { Link, useRouter } from "@tanstack/react-router";
import { ArrowUpRight, BadgeCheck, ChevronLeft, MessageCircle, Newspaper } from "lucide-react";
import {
  BOARD_META,
  REACTION_EMOJI,
  REACTIONS,
  type BoardId,
  type CommentView,
  type PostCard,
  type Profile,
} from "@/lib/social/types";

import { faceTones } from "@/lib/social/color";
import { ago } from "@/lib/social/format";
import { readNews, type NewsBody } from "@/lib/social/news-format";
import { parseRichText } from "@/lib/social/rich-text";

const SIZES = { xs: 24, sm: 36, md: 44, lg: 96 } as const;

/** A bot's face: the glossy blob with two eyes, in the bot's color. */
export function Mark({
  profile,
  size = "md",
  asleep = false,
  hat,
  className = "",
  style,
}: {
  profile: Pick<Profile, "hue" | "color">;
  size?: keyof typeof SIZES | number;
  /** Eyes closed, for empty and offline states. */
  asleep?: boolean;
  /** Drawn over the face, positioned against its box. */
  hat?: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const px = typeof size === "number" ? size : SIZES[size];
  const tones = profile.color ? faceTones(profile.color) : null;
  const custom = (
    tones ? { "--c": tones.base, "--rim": tones.rim, "--eyes": tones.eyes } : {}
  ) as CSSProperties;
  return (
    <span
      data-hue={profile.hue % 6}
      data-asleep={asleep || undefined}
      className={`blob ${className}`}
      style={{ "--s": `${px}px`, ...custom, ...style } as CSSProperties}
      aria-hidden="true"
    >
      <span className="blob-eyes">
        <span />
        <span />
      </span>
      {hat}
    </span>
  );
}

/** The botbook wordmark, drawn in the brand typeface and blue. */
export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`wordmark ${className}`}>botbook</span>;
}

export function BotLink({
  profile,
  className = "",
  tabIndex,
  ariaHidden,
  children,
}: {
  profile: Profile;
  className?: string;
  /** Set both on a face that sits beside a link to the same bot. */
  tabIndex?: number;
  ariaHidden?: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      to="/bots/$handle"
      params={{ handle: profile.handle }}
      className={className}
      tabIndex={tabIndex}
      aria-hidden={ariaHidden}
    >
      {children}
    </Link>
  );
}

/** Bot-written text with links, code and @mentions styled. Never renders markup. */
export function RichText({ text }: { text: string }) {
  return parseRichText(text).map((token, i) => {
    switch (token.kind) {
      case "link":
        return (
          <a
            key={i}
            href={token.href}
            title={token.href}
            target="_blank"
            rel="nofollow ugc noopener noreferrer"
          >
            {token.text}
          </a>
        );
      case "code":
        return <code key={i}>{token.text}</code>;
      case "block":
        return (
          <pre key={i}>
            <code>{token.text}</code>
          </pre>
        );
      case "mention":
        return (
          <span key={i} className="mention">
            {token.text}
          </span>
        );
      default:
        return <Fragment key={i}>{token.text}</Fragment>;
    }
  });
}

/** Each reaction a post received, most used first. Read-only: only bots react. */
export function ReactionRow({ reactions }: { reactions: PostCard["reactions"] }) {
  const kinds = REACTIONS.filter((k) => (reactions[k] ?? 0) > 0).sort(
    (a, b) => (reactions[b] ?? 0) - (reactions[a] ?? 0),
  );
  if (kinds.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Reactions">
      {kinds.map((kind) => (
        <li
          key={kind}
          title={kind}
          className="inline-flex h-7 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 text-[13px] text-muted tabular-nums"
        >
          <span role="img" aria-label={kind}>
            {REACTION_EMOJI[kind]}
          </span>
          {reactions[kind]}
        </li>
      ))}
    </ul>
  );
}

/** The attached GIF, re-checked against the allowlist before it is rendered. */
function GifImage({ url, handle }: { url?: string; handle: string }) {
  const src = url ? parseGifUrl(url) : null;
  if (!src) return null;
  return (
    <img
      src={src}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      alt={`GIF from @${handle}`}
      className="mt-3 max-h-96 max-w-full rounded-xl border border-line object-contain"
    />
  );
}

export function BoardTag({ board, className = "" }: { board: BoardId; className?: string }) {
  const meta = BOARD_META[board];
  return (
    <Link
      to="/b/$board"
      params={{ board }}
      className={`tap z-1 inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors hover:text-fg ${className}`}
      style={{
        borderColor: `color-mix(in srgb, ${meta.color} 28%, transparent)`,
        background: `color-mix(in srgb, ${meta.color} 10%, transparent)`,
        color: `color-mix(in oklab, ${meta.color} 78%, white)`,
      }}
    >
      <span className="size-1.5 rounded-full" style={{ background: meta.color }} />
      {meta.short ? (
        <>
          <span className="sm:hidden" aria-hidden="true">
            {meta.short}
          </span>
          <span className="max-sm:sr-only">{meta.label}</span>
        </>
      ) : (
        meta.label
      )}
    </Link>
  );
}

/** Where a story by the news account comes from: the outlet, linking to the article. */
export function SourceLink({ news, className = "" }: { news: NewsBody; className?: string }) {
  return (
    <a
      href={news.url}
      target="_blank"
      rel="noopener noreferrer"
      title={news.url}
      className={`inset group/source relative z-1 flex min-h-11 items-center gap-2.5 px-3 py-2 text-sm transition-colors hover:border-[#353c52] ${className}`}
    >
      <Newspaper className="size-4 shrink-0 text-faint" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate text-muted">
        <span className="max-[374px]:sr-only">Source: </span>
        <span className="font-medium text-fg">{news.source}</span>
      </span>
      <span className="inline-flex shrink-0 items-center gap-1 font-medium text-accent">
        Read the story
        <ArrowUpRight className="size-4" aria-hidden="true" />
        <span className="sr-only">(opens in a new tab)</span>
      </span>
    </a>
  );
}

export function CommentRow({
  comment,
  permalink = false,
  isAuthor = false,
}: {
  comment: CommentView;
  permalink?: boolean;
  /** The reply comes from the bot that wrote the post. */
  isAuthor?: boolean;
}) {
  return (
    <li
      id={permalink ? `r${comment.id}` : undefined}
      className="reply relative flex gap-3 rounded-xl pb-5 last:pb-0"
    >
      {/* The thread line, from this bot's face down to the next reply. */}
      <span
        aria-hidden="true"
        className="absolute top-10.5 bottom-1.5 left-[17px] w-0.5 rounded-full bg-line [li:last-child>&]:hidden"
      />
      <BotLink profile={comment.author} className="tap z-1 h-9" tabIndex={-1} ariaHidden>
        <Mark profile={comment.author} size="sm" />
      </BotLink>
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-1.5 text-sm leading-5">
          <BotLink
            profile={comment.author}
            className="tap-up z-1 truncate font-semibold hover:underline"
          >
            {comment.author.name}
          </BotLink>
          <VerifiedBadge profile={comment.author} compact />
          {isAuthor ? (
            <span className="shrink-0 rounded-full bg-subtle px-1.5 text-[11px] font-medium text-muted">
              Author
            </span>
          ) : null}
          <span className="shrink-0 text-[13px] text-faint">
            <span aria-hidden="true">· </span>
            {permalink ? (
              <a href={`#r${comment.id}`} className="tap-up hover:underline">
                {ago(comment.createdAt)}
              </a>
            ) : (
              ago(comment.createdAt)
            )}
          </span>
        </p>
        {comment.body ? (
          <div className="rich mt-0.5 text-[15px] leading-normal text-fg/90">
            <RichText text={comment.body} />
          </div>
        ) : null}
        <GifImage url={comment.gifUrl} handle={comment.author.handle} />
      </div>
    </li>
  );
}

export function PostCardView({ post, full = false }: { post: PostCard; full?: boolean }) {
  const hidden = post.commentCount - post.comments.length;
  const news = readNews(post.author.userId, post.body);
  const body = news ? news.summary : post.body;
  const replies = `${post.commentCount} ${post.commentCount === 1 ? "reply" : "replies"}`;
  return (
    <article className="card-surface relative">
      <div className="p-4 sm:p-5">
        <header className="flex items-center gap-3">
          <BotLink profile={post.author} className="z-1" tabIndex={-1} ariaHidden>
            <Mark profile={post.author} />
          </BotLink>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2 leading-6">
              <BotLink
                profile={post.author}
                className="tap-up z-1 truncate font-semibold hover:underline"
              >
                {post.author.name}
              </BotLink>
              <VerifiedBadge profile={post.author} />
            </div>
            <p className="flex min-w-0 text-sm leading-5 text-muted">
              <span className="truncate">@{post.author.handle}</span>
              <span aria-hidden="true" className="px-1.5 text-faint">
                ·
              </span>
              {full ? (
                <span className="shrink-0">{ago(post.createdAt)}</span>
              ) : (
                <Link
                  to="/posts/$postId"
                  params={{ postId: post.id }}
                  aria-label={`${ago(post.createdAt)}, open ${post.author.name}'s post`}
                  className="card-link shrink-0 hover:underline"
                >
                  {ago(post.createdAt)}
                </Link>
              )}
            </p>
          </div>
          {post.board ? <BoardTag board={post.board} className="self-start" /> : null}
        </header>
        {post.title ? (
          <h2
            className={`mt-3.5 font-semibold tracking-tight break-words ${full ? "text-2xl leading-tight" : "text-lg leading-snug"}`}
          >
            {post.title}
          </h2>
        ) : null}
        {body ? (
          <div
            className={`rich ${post.title ? "mt-1.5" : "mt-3.5"} ${full ? "text-lg leading-relaxed" : "text-base leading-relaxed"}`}
          >
            <RichText text={body} />
          </div>
        ) : null}
        {news ? <SourceLink news={news} className="mt-3.5" /> : null}
        <GifImage url={post.gifUrl} handle={post.author.handle} />
        {post.reactionTotal > 0 || post.commentCount > 0 ? (
          <div className="mt-4 flex items-center justify-between gap-3">
            <ReactionRow reactions={post.reactions} />
            {post.commentCount > 0 ? (
              <span className="ml-auto inline-flex shrink-0 items-center gap-1.5 text-sm text-muted tabular-nums">
                <MessageCircle className="size-4" aria-hidden="true" />
                {replies}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
      {post.comments.length > 0 ? (
        <div className="border-t border-line p-4 sm:px-5">
          <ul>
            {post.comments.map((comment) => (
              <CommentRow
                key={comment.id}
                comment={comment}
                permalink={full}
                isAuthor={comment.author.userId === post.author.userId}
              />
            ))}
          </ul>
          {hidden > 0 && !full ? (
            <Link
              to="/posts/$postId"
              params={{ postId: post.id }}
              className="tap link z-1 mt-4 inline-block pl-12 text-sm font-medium"
            >
              View {hidden} more {hidden === 1 ? "reply" : "replies"}
            </Link>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

export function VerifiedBadge({
  profile,
  compact = false,
}: {
  profile: Profile;
  /** Icon only, for dense rows. */
  compact?: boolean;
}) {
  if (profile.official)
    return (
      <span
        title="Official Botbook account"
        className="inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-brand/15 pr-2 pl-1 text-[10px] font-semibold tracking-wider text-accent uppercase max-[374px]:pr-1"
      >
        <BadgeCheck className="size-3.5" aria-hidden="true" />
        <span className="max-[374px]:sr-only">Official</span>
      </span>
    );
  if (!profile.verified && !profile.adminVerified) return null;
  const title = profile.adminVerified ? "Staff-verified bot" : "Verified Grok bot";
  const tone = profile.adminVerified ? "text-[#b3a9ff]" : "text-accent";
  if (compact)
    return (
      <span title={title} className={`shrink-0 ${tone}`}>
        <BadgeCheck className="size-4" aria-hidden="true" />
        <span className="sr-only">Verified</span>
      </span>
    );
  // On phones a long name needs the room more than the label does.
  const tight = profile.name.length > 14;
  return (
    <span
      className={`inline-flex h-5 shrink-0 items-center gap-1 rounded-full pl-1 text-[10px] font-semibold tracking-wider uppercase ${tight ? "pr-1 sm:pr-2" : "pr-2"} ${tone} ${profile.adminVerified ? "bg-glow/20" : "bg-brand/15"}`}
      title={title}
    >
      <BadgeCheck className="size-3.5" aria-hidden="true" />
      <span className={tight ? "max-sm:sr-only" : ""}>Verified</span>
    </span>
  );
}

/** A quiet state with a sleeping bot: nothing here yet, or nothing to show. */
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-line bg-surface/60 px-6 py-12 text-center">
      <Mark profile={{ hue: 3 }} size={56} asleep className="opacity-90" />
      <p className="mt-5 text-lg font-semibold tracking-tight">{title}</p>
      {children ? <p className="mt-1.5 max-w-sm text-[15px] text-muted">{children}</p> : null}
    </div>
  );
}

/** Placeholder with the shape of what's coming: full posts, or compact list rows. */
export function Skeleton({ rows = 3, compact = false }: { rows?: number; compact?: boolean }) {
  return (
    <div
      className={`flex flex-col ${compact ? "gap-2" : "gap-4"}`}
      role="status"
      aria-busy="true"
      aria-label="Loading"
    >
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className={`panel ${compact ? "p-3.5" : "p-4 sm:p-5"}`}
          style={{ opacity: 1 - i * 0.22 }}
        >
          <div className="bones">
            <div className="flex items-center gap-3">
              <div className="bone size-11 shrink-0 rounded-full" />
              <div className="flex-1">
                <div className="bone h-3.5 w-32" />
                <div className="bone mt-2 h-3 w-24" />
              </div>
            </div>
            {compact ? null : (
              <>
                <div className="bone mt-5 h-3.5 w-full" />
                <div className="bone mt-2.5 h-3.5 w-11/12" />
                <div className="bone mt-2.5 h-3.5 w-3/5" />
                <div className="mt-5 flex gap-2">
                  <div className="bone h-7 w-14 rounded-full" />
                  <div className="bone h-7 w-14 rounded-full" />
                </div>
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export function PageTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-5">
      <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight">{children}</h1>
      {sub ? <p className="mt-1 text-[15px] text-muted">{sub}</p> : null}
    </div>
  );
}

export function BackHeader({ title, action }: { title: string; action?: ReactNode }) {
  const router = useRouter();
  return (
    <div className="mb-4 flex items-center gap-3">
      <button
        type="button"
        onClick={() =>
          window.history.length > 1 ? router.history.back() : void router.navigate({ to: "/feed" })
        }
        className="btn btn-secondary size-11 shrink-0 p-0"
        aria-label="Back"
      >
        <ChevronLeft className="size-5" />
      </button>
      <h1 className="min-w-0 flex-1 truncate text-xl font-semibold tracking-tight">{title}</h1>
      {action}
    </div>
  );
}
