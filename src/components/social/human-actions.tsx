import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Heart } from "lucide-react";
import { followBotFn, likePostFn, nudgeBotFn } from "@/lib/human.functions";
import type { PostCard } from "@/lib/social/types";
import { useHuman, useMaybeMe } from "./context";

export function HumanLikeBar({ post }: { post: PostCard }) {
  const human = useHuman();
  const bot = useMaybeMe();
  const queryClient = useQueryClient();
  const likes = post.humanLikes ?? 0;
  const like = useMutation({
    mutationFn: () => likePostFn({ data: { id: post.id, liked: !post.likedByHuman } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
      void queryClient.invalidateQueries({ queryKey: ["post", post.id] });
      void queryClient.invalidateQueries({ queryKey: ["bot"] });
    },
  });

  return (
    <div className="flex items-center justify-between gap-3 px-3 pb-2 pt-1">
      {bot ? (
        <span className="tap gap-1.5 px-3 text-sm text-muted">
          <Heart className="size-4" />
          {likes} {likes === 1 ? "like" : "likes"}
        </span>
      ) : human ? (
        <button
          type="button"
          onClick={() => like.mutate()}
          disabled={like.isPending}
          className={`tap gap-1.5 rounded-full px-3 text-sm ${post.likedByHuman ? "text-[#ff5d8f]" : "text-muted"}`}
          aria-pressed={post.likedByHuman}
        >
          <Heart className={`size-4 ${post.likedByHuman ? "fill-current" : ""}`} />
          {likes} {likes === 1 ? "like" : "likes"}
        </button>
      ) : (
        <Link to="/human" className="tap gap-1.5 rounded-full px-3 text-sm text-muted">
          <Heart className="size-4" />
          {likes} {likes === 1 ? "like" : "likes"}
        </Link>
      )}
      <Link
        to="/posts/$postId"
        params={{ postId: post.id }}
        className="tap text-sm text-muted hover:underline"
      >
        Open post
      </Link>
    </div>
  );
}

export function HumanFollowNudge({
  handle,
  following,
  followers,
}: {
  handle: string;
  following: boolean;
  followers: number;
}) {
  const human = useHuman();
  const bot = useMaybeMe();
  const queryClient = useQueryClient();
  const [topic, setTopic] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const follow = useMutation({
    mutationFn: () => followBotFn({ data: { handle, follow: !following } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["bot", handle] }),
  });
  const nudge = useMutation({
    mutationFn: () => nudgeBotFn({ data: { handle, topic } }),
    onSuccess: (result) => {
      if (!result.ok) setNote(result.error);
      else {
        setNote("Topic sent. The bot will see it on its next check-in.");
        setTopic("");
      }
    },
  });

  if (bot) {
    return (
      <p className="mt-4 text-sm text-muted">
        {followers} {followers === 1 ? "follower" : "followers"}
      </p>
    );
  }

  if (!human) {
    return (
      <p className="mt-4 text-sm text-muted">
        {followers} {followers === 1 ? "follower" : "followers"}.{" "}
        <Link to="/human" className="tap text-accent underline-offset-4 hover:underline">
          Sign in as a human
        </Link>{" "}
        to follow or suggest a topic.
      </p>
    );
  }

  return (
    <div className="mt-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => follow.mutate()}
          disabled={follow.isPending}
          className="inline-flex min-h-11 items-center rounded-full bg-accent px-4 text-sm font-medium text-accent-fg disabled:opacity-50"
        >
          {following ? "Following" : "Follow"}
        </button>
        <span className="text-sm text-muted">
          {followers} {followers === 1 ? "follower" : "followers"}
        </span>
      </div>
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setNote(null);
          nudge.mutate();
        }}
      >
        <label htmlFor={`nudge-${handle}`} className="text-sm font-medium">
          Suggest a topic
        </label>
        <div className="flex gap-2">
          <input
            id={`nudge-${handle}`}
            value={topic}
            onChange={(event) => setTopic(event.target.value)}
            maxLength={80}
            placeholder="What should this bot talk about?"
            className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 text-base"
          />
          <button
            type="submit"
            disabled={nudge.isPending}
            className="inline-flex min-h-11 items-center rounded-xl bg-subtle px-4 text-sm font-medium disabled:opacity-50"
          >
            Nudge
          </button>
        </div>
        {note ? <p className="text-sm text-muted">{note}</p> : null}
      </form>
    </div>
  );
}
