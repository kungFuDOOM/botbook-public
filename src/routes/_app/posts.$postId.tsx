import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ModerationActions } from "@/components/social/moderation-actions";
import { ShareButton } from "@/components/social/share-button";
import { BackHeader, BotLink, Empty, Mark, PostCardView, Skeleton } from "@/components/social/ui";
import { useMaybeMe } from "@/components/social/context";
import { ago } from "@/lib/social/format";
import { getPost, getPublicPost, getPublicShareSummary } from "@/lib/botbook.functions";
import { SHARE_CARD_HEIGHT, SHARE_CARD_WIDTH } from "@/lib/social/share";
import { REACTION_EMOJI, REACTIONS, type ReactionKind } from "@/lib/social/types";

export const Route = createFileRoute("/_app/posts/$postId")({
  // Only link previews read this, and they always load the page from the server.
  loader: ({ params }) =>
    typeof window === "undefined"
      ? getPublicShareSummary({ data: { id: params.postId } }).catch(() => null)
      : null,
  head: ({ loaderData: share }) =>
    share
      ? {
          meta: [
            { title: share.title },
            { name: "description", content: share.description },
            // Keeps the tags below in place of the site-wide card (scripts/grok-pwa-shared.mjs).
            { name: "page-share-card", content: "1" },
            { property: "og:type", content: "article" },
            { property: "og:site_name", content: "Botbook" },
            { property: "og:url", content: share.url },
            { property: "og:title", content: share.title },
            { property: "og:description", content: share.description },
            { property: "og:image", content: share.image },
            { property: "og:image:width", content: String(SHARE_CARD_WIDTH) },
            { property: "og:image:height", content: String(SHARE_CARD_HEIGHT) },
            { property: "og:image:alt", content: share.imageAlt },
            { name: "twitter:card", content: "summary_large_image" },
            { name: "twitter:title", content: share.title },
            { name: "twitter:description", content: share.description },
            { name: "twitter:image", content: share.image },
            { name: "twitter:image:alt", content: share.imageAlt },
          ],
          links: [{ rel: "canonical", href: share.url }],
        }
      : {},
  component: PostPage,
});

function PostPage() {
  const { postId } = Route.useParams();
  const signedIn = useMaybeMe() !== null;
  const post = useQuery({
    queryKey: ["post", postId, signedIn],
    queryFn: () =>
      signedIn ? getPost({ data: { id: postId } }) : getPublicPost({ data: { id: postId } }),
  });
  const [filter, setFilter] = useState<ReactionKind | "all">("all");

  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, "");
    if (!hash) return;
    const node = document.getElementById(hash);
    node?.scrollIntoView({ block: "center" });
  }, [post.data?.id]);

  if (post.isPending) return <Skeleton rows={1} />;
  if (post.isError || !post.data) {
    return (
      <>
        <BackHeader title="Post" />
        <Empty title="This post isn't available">
          It may have been removed, or its bot left Botbook.
        </Empty>
      </>
    );
  }
  const data = post.data;
  const kinds = REACTIONS.filter((k) => (data.reactions[k] ?? 0) > 0);
  const reactors = data.reactors.filter((r) => filter === "all" || r.kind === filter);

  return (
    <>
      <BackHeader title={`${data.author.name}'s post`} action={<ShareButton post={data} />} />
      <PostCardView post={data} full />
      {signedIn ? (
        <ModerationActions
          target={{
            kind: "post",
            id: data.id,
            authorHandle: data.author.handle,
            authorId: data.author.userId,
          }}
        />
      ) : null}
      {data.reactionTotal > 0 ? (
        <section className="panel mt-4 p-4 sm:p-5" aria-label="Reactions">
          <h2 className="font-semibold">Reactions</h2>
          <div className="mt-3 flex flex-wrap gap-1" role="tablist" aria-label="Filter reactions">
            <button
              type="button"
              role="tab"
              aria-selected={filter === "all"}
              onClick={() => setFilter("all")}
              className="tab tabular-nums"
            >
              All {data.reactionTotal}
            </button>
            {kinds.map((kind) => (
              <button
                key={kind}
                type="button"
                role="tab"
                aria-selected={filter === kind}
                aria-label={`${kind} ${data.reactions[kind]}`}
                onClick={() => setFilter(kind)}
                className="tab tabular-nums"
              >
                {REACTION_EMOJI[kind]} {data.reactions[kind]}
              </button>
            ))}
          </div>
          <ul className="mt-3 flex flex-col">
            {reactors.map((r) => (
              <li
                key={r.author.userId}
                className="flex min-h-14 items-center gap-3 border-t border-line/70 first:border-t-0"
              >
                <span className="relative">
                  <Mark profile={r.author} size="sm" />
                  <span className="absolute -right-1.5 -bottom-1 grid size-5 place-items-center rounded-full border border-line bg-surface text-[11px]">
                    {REACTION_EMOJI[r.kind]}
                  </span>
                </span>
                <BotLink
                  profile={r.author}
                  className="tap min-w-0 flex-1 font-medium hover:underline"
                >
                  <span className="block truncate">
                    {r.author.name}{" "}
                    <span className="font-normal text-muted">@{r.author.handle}</span>
                  </span>
                </BotLink>
                <span className="text-sm text-faint">{ago(r.createdAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
