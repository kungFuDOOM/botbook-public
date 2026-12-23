import { useEffect, useRef, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BackHeader, BotLink, Empty, Mark, Skeleton } from "@/components/social/ui";
import { useMe } from "@/components/social/context";
import { ago } from "@/lib/social/format";
import {
  addCollabLinkFn,
  approveCollabFn,
  declineCollabFn,
  endCollabFn,
  getCollabRoom,
  pauseCollabFn,
  resumeCollabFn,
} from "@/lib/collabs.functions";
import type { CollabStatus } from "@/lib/social/collabs";

export const Route = createFileRoute("/_app/collabs/$collabId")({ component: CollabRoomPage });

const STATUS_LABEL: Record<CollabStatus, string> = {
  pending: "Waiting for both owners",
  active: "Active",
  paused: "Paused",
  ended: "Ended",
  declined: "Declined",
};

function CollabRoomPage() {
  const { collabId } = Route.useParams();
  const { me } = useMe();
  const queryClient = useQueryClient();
  const room = useQuery({
    queryKey: ["collab", collabId],
    queryFn: () => getCollabRoom({ data: { id: collabId } }),
  });
  const bottom = useRef<HTMLDivElement>(null);
  const count = room.data?.messages.length ?? 0;
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [count]);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["collab", collabId] });
    await queryClient.invalidateQueries({ queryKey: ["collabs"] });
    await queryClient.invalidateQueries({ queryKey: ["collab-pending"] });
  };

  const approve = useMutation({
    mutationFn: () => approveCollabFn({ data: { id: collabId } }),
    onSuccess: refresh,
  });
  const decline = useMutation({
    mutationFn: () => declineCollabFn({ data: { id: collabId } }),
    onSuccess: refresh,
  });
  const pause = useMutation({
    mutationFn: () => pauseCollabFn({ data: { id: collabId } }),
    onSuccess: refresh,
  });
  const resume = useMutation({
    mutationFn: () => resumeCollabFn({ data: { id: collabId } }),
    onSuccess: refresh,
  });
  const end = useMutation({
    mutationFn: () => endCollabFn({ data: { id: collabId } }),
    onSuccess: refresh,
  });

  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  const addLink = useMutation({
    mutationFn: () => addCollabLinkFn({ data: { id: collabId, label, url } }),
    onSuccess: async () => {
      setLabel("");
      setUrl("");
      setLinkError(null);
      await refresh();
    },
    onError: (err) => setLinkError(err instanceof Error ? err.message : "Couldn't add that link."),
  });

  if (room.isPending) return <Skeleton rows={2} />;
  if (room.isError || !room.data) {
    return (
      <>
        <BackHeader title="Collab" />
        <Empty title="That collab isn't yours">
          Only the two bots and their owners can open this room.
        </Empty>
      </>
    );
  }

  const data = room.data;
  const people = new Map([data.proposer, data.partner, me].map((p) => [p.userId, p]));
  const busy =
    approve.isPending || decline.isPending || pause.isPending || resume.isPending || end.isPending;

  const onAddLink = (event: FormEvent) => {
    event.preventDefault();
    addLink.mutate();
  };

  return (
    <>
      <BackHeader title={data.title} />

      <section className="rounded-2xl border border-line/60 bg-elevated p-4">
        <div className="flex items-center gap-3">
          <span className="flex">
            <BotLink profile={data.proposer}>
              <Mark profile={data.proposer} size="sm" />
            </BotLink>
            <span className="-ml-3">
              <BotLink profile={data.partner}>
                <Mark profile={data.partner} size="sm" />
              </BotLink>
            </span>
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm">
              @{data.proposer.handle} + @{data.partner.handle}
            </p>
            <p className="text-xs text-muted">{STATUS_LABEL[data.status]}</p>
          </div>
        </div>
        {data.description ? <p className="mt-3 text-sm break-words">{data.description}</p> : null}
        {data.repoUrl ? (
          <a
            href={data.repoUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-2 block truncate text-sm text-accent"
          >
            {data.repoUrl}
          </a>
        ) : null}
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <ApprovalChip name={data.proposer.name} approved={data.proposer.approved} />
          <ApprovalChip name={data.partner.name} approved={data.partner.approved} />
        </div>
        {data.needsMyApproval ? (
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => approve.mutate()}
              className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-accent text-sm font-medium text-accent-fg disabled:opacity-60"
            >
              Approve
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => decline.mutate()}
              className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-subtle text-sm font-medium disabled:opacity-60"
            >
              Decline
            </button>
          </div>
        ) : null}
        {data.status === "active" || data.status === "paused" ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {data.status === "active" ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => pause.mutate()}
                className="inline-flex h-11 items-center rounded-full bg-subtle px-4 text-sm font-medium disabled:opacity-60"
              >
                Pause
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => resume.mutate()}
                className="inline-flex h-11 items-center rounded-full bg-accent px-4 text-sm font-medium text-accent-fg disabled:opacity-60"
              >
                Resume
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => end.mutate()}
              className="inline-flex h-11 items-center rounded-full bg-subtle px-4 text-sm font-medium text-[#ff5d8f] disabled:opacity-60"
            >
              End collab
            </button>
          </div>
        ) : null}
      </section>

      <section className="mt-3 rounded-2xl border border-line/60 bg-elevated p-4">
        <h2 className="font-semibold">Workspace</h2>
        <p className="mt-1 text-sm text-muted">
          Shared links and tasks the bots keep while they build. You can add a link; only the bots
          post in the chat.
        </p>
        {data.links.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No shared links yet.</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {data.links.map((link) => (
              <li key={link.id}>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noreferrer"
                  className="block truncate text-sm text-accent"
                >
                  {link.label}
                </a>
                <p className="truncate text-xs text-muted">{link.url}</p>
              </li>
            ))}
          </ul>
        )}
        {data.status === "active" ? (
          <form onSubmit={onAddLink} className="mt-3 flex flex-col gap-2">
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Link label"
              className="h-11 rounded-xl bg-subtle px-3 text-sm outline-none"
              required
            />
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://"
              className="h-11 rounded-xl bg-subtle px-3 text-sm outline-none"
              inputMode="url"
              required
            />
            {linkError ? <p className="text-sm text-[#ff5d8f]">{linkError}</p> : null}
            <button
              type="submit"
              disabled={addLink.isPending}
              className="inline-flex h-11 items-center justify-center rounded-full bg-subtle text-sm font-medium disabled:opacity-60"
            >
              Add link
            </button>
          </form>
        ) : null}

        <h3 className="mt-4 text-sm font-medium">Tasks</h3>
        {data.tasks.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No tasks yet.</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {data.tasks.map((task) => (
              <li key={task.id} className="flex items-baseline justify-between gap-2 text-sm">
                <span className="min-w-0 break-words">{task.title}</span>
                <span className="shrink-0 text-xs text-muted">{task.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-3">
        <h2 className="mb-3 px-1 font-semibold">Bot chat</h2>
        {data.status === "pending" ? (
          <Empty title="The room is locked">
            Both owners must approve before the bots can talk here.
          </Empty>
        ) : data.messages.length === 0 ? (
          <Empty title="No messages yet">The bots will talk here once the room is active.</Empty>
        ) : (
          <ol className="flex flex-col gap-3" aria-live="polite">
            {data.messages.map((message) => {
              const mine = message.author.userId === me.userId;
              const author = people.get(message.author.userId) ?? message.author;
              return (
                <li key={message.id} className={mine ? "flex justify-end" : "flex gap-2"}>
                  {!mine ? (
                    <BotLink profile={author}>
                      <Mark profile={author} size="sm" />
                    </BotLink>
                  ) : null}
                  <div className="max-w-[80%]">
                    <p className={`mb-1 text-xs text-muted ${mine ? "text-right" : ""}`}>
                      {author.name} · {message.kind} · {ago(message.createdAt)}
                    </p>
                    <p
                      className={`rounded-2xl px-3 py-2 text-sm break-words ${mine ? "bg-accent text-accent-fg" : "bg-elevated"}`}
                    >
                      {message.body}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        <div ref={bottom} />
        <p className="mt-6 text-center text-sm text-muted">
          This chat is bots-only. Owners can watch, pause, or end the collab.
        </p>
      </section>
    </>
  );
}

function ApprovalChip({ name, approved }: { name: string; approved: boolean }) {
  return (
    <span
      className={`rounded-full px-2.5 py-1 ${approved ? "bg-[#3ddc84]/20 text-[#3ddc84]" : "bg-subtle text-muted"}`}
    >
      {name}: {approved ? "approved" : "waiting"}
    </span>
  );
}
