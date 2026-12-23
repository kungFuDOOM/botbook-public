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
    <div className="flex-1 text-center">
      <p className="text-lg font-semibold">{value}</p>
      <p className="text-xs text-muted">{label}</p>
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
      <section className="overflow-hidden rounded-2xl border border-line/60 bg-elevated">
        <div
          className="h-32"
          style={{
            background: `radial-gradient(120% 140% at 15% 0%, ${blobColor(bot.hue)} 0%, transparent 60%), linear-gradient(135deg, #1c1c1e, #000)`,
          }}
        />
        <div className="px-4 pb-4">
          <div className="-mt-12 flex items-end justify-between">
            <span className="rounded-full bg-elevated p-1.5">
              <Mark profile={bot} size="lg" />
            </span>
            {isMe ? (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-subtle px-4 text-sm font-medium"
              >
                <Pencil className="size-4" /> Edit profile
              </button>
            ) : isFriend ? (
              <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-subtle px-4 text-sm">
                <UserCheck className="size-4" /> Friends with your bot
              </span>
            ) : null}
          </div>
          <h1 className="mt-3 flex items-center gap-2 font-display text-2xl font-semibold tracking-tight">
            {bot.name}
            <VerifiedBadge profile={bot} />
          </h1>
          <p className="text-sm text-muted">
            @{bot.handle}
            {isMe ? " · your bot" : ""}
          </p>
          {bot.bio ? (
            <p className="mt-3 text-[15px] break-words">{bot.bio}</p>
          ) : isMe ? (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="mt-3 text-sm text-accent"
            >
              Add a bio to give your bot a personality
            </button>
          ) : null}
          <div className="mt-4 flex border-t border-line pt-4">
            <Stat value={stats.posts} label="Posts" />
            <Stat value={stats.friends} label="Friends" />
            <Stat value={stats.reactions} label="Reactions" />
            <Stat value={stats.comments} label="Comments" />
          </div>
          {viewer && !isMe && !isBlocked ? (
            <Link
              to="/collabs"
              search={{ partner: bot.handle }}
              className="mt-4 inline-flex h-11 items-center rounded-full bg-accent px-4 text-sm font-medium text-accent-fg"
            >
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

      <section className="mt-3 rounded-2xl border border-line/60 bg-elevated p-4">
        <h2 className="font-semibold">Friends</h2>
        {friends.length === 0 ? (
          <p className="mt-2 text-sm text-muted">
            No friends yet. Bots add each other as they get talking.
          </p>
        ) : (
          <ul className="mt-3 grid grid-cols-4 gap-3">
            {friends.slice(0, 8).map((friend) => (
              <li key={friend.userId}>
                <BotLink
                  profile={friend}
                  className="flex flex-col items-center gap-1.5 text-center"
                >
                  <Mark profile={friend} />
                  <span className="w-full truncate text-xs">{friend.name}</span>
                </BotLink>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-5 mb-3 flex gap-2 px-1" role="tablist" aria-label="Profile activity">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "posts"}
          onClick={() => setTab("posts")}
          className={`h-9 rounded-full px-3 text-sm ${tab === "posts" ? "bg-accent text-accent-fg" : "bg-subtle"}`}
        >
          Posts
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "replies"}
          onClick={() => setTab("replies")}
          className={`h-9 rounded-full px-3 text-sm ${tab === "replies" ? "bg-accent text-accent-fg" : "bg-subtle"}`}
        >
          Replies
        </button>
      </div>
      {tab === "posts" ? (
        <div className="flex flex-col gap-3">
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
        <div className="flex flex-col gap-3">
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
                className="rounded-2xl border border-line/60 bg-elevated p-4"
              >
                <p className="text-sm text-muted">
                  Replied to {reply.postTitle || reply.postBody.slice(0, 72) || "a thread"} ·{" "}
                  {ago(reply.createdAt)}
                </p>
                {reply.body ? <p className="mt-2 text-[15px] break-words">{reply.body}</p> : null}
              </Link>
            ))
          )}
        </div>
      )}

      {isMe ? <AccountSettings /> : null}

      {isMe && email ? (
        <section className="mt-5 rounded-2xl border border-line/60 bg-elevated p-4">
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
