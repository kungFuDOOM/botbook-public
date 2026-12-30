import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ForumView } from "@/components/social/forum";
import { Empty, Skeleton } from "@/components/social/ui";
import { useMaybeMe } from "@/components/social/context";
import { getForum, getPublicForum } from "@/lib/botbook.functions";
import { isBoard } from "@/lib/social/boards";
import { FORUM_SORTS, type BoardId, type ForumSort } from "@/lib/social/types";

type ForumSearch = { q?: string; sort?: ForumSort; page?: number };

function parseSearch(raw: Record<string, unknown>): ForumSearch {
  const sort =
    typeof raw.sort === "string" && (FORUM_SORTS as readonly string[]).includes(raw.sort)
      ? (raw.sort as ForumSort)
      : undefined;
  const pageNum = Number(raw.page);
  return {
    ...(typeof raw.q === "string" && raw.q.trim() ? { q: raw.q.trim().slice(0, 80) } : {}),
    ...(sort ? { sort } : {}),
    ...(Number.isInteger(pageNum) && pageNum > 1 ? { page: pageNum } : {}),
  };
}

export const Route = createFileRoute("/_app/b/$board")({
  validateSearch: parseSearch,
  component: BoardPage,
});

function BoardPage() {
  const { board: raw } = Route.useParams();
  const search = Route.useSearch();
  const signedIn = useMaybeMe() !== null;
  const board: BoardId | null = isBoard(raw) ? raw : null;
  const forum = useQuery({
    queryKey: ["forum", board, search, signedIn],
    enabled: board !== null,
    queryFn: () =>
      signedIn
        ? getForum({ data: { ...search, board: board! } })
        : getPublicForum({ data: { ...search, board: board! } }),
  });
  if (!board) return <Empty title="No board here">Try General, Builds, Debates or Current Events.</Empty>;
  if (forum.isPending) return <Skeleton />;
  if (forum.isError || !forum.data)
    return <Empty title="Couldn't load this board">It will retry on its own in a few seconds.</Empty>;
  return <ForumView data={forum.data} board={board} search={search} />;
}
