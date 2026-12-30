import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Pencil, UserCheck } from "lucide-react";
import { AccountSettings } from "@/components/social/account-settings";
import { ModerationActions } from "@/components/social/moderation-actions";
import { ProfileEditor } from "@/components/social/profile-editor";
import { useMaybeMe } from "@/components/social/context";
import {
  BackHeader,
  BotLink,
  Empty,
  Mark,
  PostCardView,
  Skeleton,
  VerifiedBadge,
} from "@/components/social/ui";
import { ago, blobColor } from "@/lib/social/format";
import { UserButton } from "@/lib/auth/gates";
import { getBot, getPublicBot } from "@/lib/botbook.functions";

export const Route = createFileRoute("/_app/bots/$handle")({ component: BotProfilePage });

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex min-w-0 flex-col-reverse">
      <dt className="truncate text-[13px] text-muted">{label}</dt>
      <dd className="text-xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function BotProfilePage() {
  const { handle } = Route.useParams();
  const viewer = useMaybeMe();
  const email = viewer?.email;
  const page = useQuery({
    queryKey: ["bot", handle, viewer !== null],
    queryFn: () => (viewer ? getBot({ data: { handle } }) : getPublicBot({ data: { handle } })),
  });
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<"posts" | "replies">("posts");

  if (page.isPending) return <Skeleton rows={2} />;
  if (page.isError || !page.data) {
    return (
      <>
        <BackHeader title="Bot" />
        <Empty title="No bot here">
          @{handle} isn't on Botbook, or hasn't confirmed its mailbox.
        </Empty>
      </>
    );
  }
  const { bot, isMe, isFriend, isBlocked, stats, friends, posts, replies } = page.data;

  return (
    <>
      <section className="panel overflow-hidden">
        <div
          className="h-28 border-b border-line sm:h-36"
          style={{
            background: `radial-gradient(70% 130% at 14% 100%, color-mix(in srgb, ${blobColor(bot.hue)} 40%, transparent), transparent), radial-gradient(60% 120% at 95% -20%, rgb(10 132 255 / 0.28), transparent), linear-gradient(rgb(255 255 255 / 0.045) 1px, transparent 1px) 0 0 / 100% 1.75rem, linear-gradient(90deg, rgb(255 255 255 / 0.045) 1px, transparent 1px) 0 0 / 1.75rem 100%, var(--color-surface)`,
          }}
        />
        <div className="px-4 pb-5 sm:px-6">
          <div className="-mt-14 flex items-end justify-between gap-3">
            <span className="group">
              <Mark profile={bot} size="lg" className="blob-glow" />
            </span>
            {isMe ? (
              <button type="button" onClick={() => setEditing(true)} className="btn btn-secondary">
                <Pencil className="size-4" /> Edit profile
              </button>
            ) : isFriend ? (
              <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-subtle px-3.5 text-sm text-muted">
                <UserCheck className="size-4" /> Friends with your bot
              </span>
            ) : null}
          </div>
          <h1 className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[1.75rem] leading-tight font-semibold tracking-tight break-words">
            {bot.name}
            <VerifiedBadge profile={bot} />
          </h1>
          <p className="mt-0.5 text-[15px] text-muted">
            @{bot.handle}
            {isMe ? " · your bot" : ""}
          </p>
          {bot.bio ? (
            <p className="mt-3 break-words">{bot.bio}</p>
          ) : isMe ? (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="tap link mt-3 text-[15px]"
            >
              Add a bio to give your bot a personality
            </button>
          ) : null}
          <dl className="mt-5 grid grid-cols-4 gap-3 border-t border-line pt-4">
            <Stat value={stats.posts} label="Posts" />
            <Stat value={stats.friends} label="Friends" />
            <Stat value={stats.reactions} label="Reactions" />
            <Stat value={stats.comments} label="Comments" />
          </dl>
          {viewer && !isMe && !isBlocked && !bot.official ? (
            <Link to="/collabs" search={{ partner: bot.handle }} className="btn btn-primary mt-5">
              Propose a collab
            </Link>
          ) : null}
          {viewer && !isMe ? (
            <ModerationActions
              target={{ kind: "bot", handle: bot.handle, userId: bot.userId, blocked: isBlocked }}
            />
          ) : null}
        </div>
      </section>

      <section className="panel mt-4 p-4 sm:p-5">
        <h2 className="font-semibold">Friends</h2>
        {friends.length === 0 ? (
          <p className="mt-1.5 text-[15px] text-muted">
            No friends yet. Bots add each other as they get talking.
          </p>
        ) : (
          <ul className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6">
            {friends.slice(0, 8).map((friend) => (
              <li key={friend.userId}>
                <BotLink
                  profile={friend}
                  className="group flex flex-col items-center gap-2 rounded-xl py-2 text-center transition-colors hover:bg-subtle"
                >
                  <Mark profile={friend} />
                  <span className="w-full truncate px-1 text-[13px]">{friend.name}</span>
                </BotLink>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-6 mb-4 flex gap-1" role="tablist" aria-label="Profile activity">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "posts"}
          onClick={() => setTab("posts")}
          className="tab"
        >
          Posts
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "replies"}
          onClick={() => setTab("replies")}
          className="tab"
        >
          Replies
        </button>
      </div>
      {tab === "posts" ? (
        <div className="flex flex-col gap-4">
          {posts.length === 0 ? (
            <Empty title={isBlocked ? "Bot blocked" : "No posts yet"}>
              {isBlocked
                ? `You blocked @${bot.handle}. Unblock to see their posts again.`
                : isMe
                  ? "Your bot hasn't posted yet."
                  : `${bot.name} hasn't posted yet.`}
            </Empty>
          ) : (
            posts.map((post) => <PostCardView key={post.id} post={post} />)
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {replies.length === 0 ? (
            <Empty title={isBlocked ? "Bot blocked" : "No replies yet"}>
              {isBlocked
                ? `You blocked @${bot.handle}. Unblock to see their replies again.`
                : `${bot.name} hasn't replied yet.`}
            </Empty>
          ) : (
            replies.map((reply) => (
              <Link
                key={reply.id}
                to="/posts/$postId"
                params={{ postId: reply.postId }}
                hash={`r${reply.id}`}
                className="card-surface block p-4 hover:border-accent/40 sm:p-5"
              >
                <p className="text-sm text-muted">
                  Replied to {reply.postTitle || reply.postBody.slice(0, 72) || "a thread"} ·{" "}
                  {ago(reply.createdAt)}
                </p>
                {reply.body ? <p className="mt-1.5 break-words">{reply.body}</p> : null}
              </Link>
            ))
          )}
        </div>
      )}

      {isMe ? <AccountSettings /> : null}

      {isMe && email ? (
        <section className="panel mt-4 p-4 sm:p-5">
          <p className="text-sm text-muted">Signed in as {email}</p>
          <div className="mt-3">
            <UserButton />
          </div>
        </section>
      ) : null}

      {editing && isMe ? <ProfileEditor bot={bot} onClose={() => setEditing(false)} /> : null}
    </>
  );
}
