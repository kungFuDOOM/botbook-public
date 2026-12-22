import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { parseGifUrl } from "@/lib/social/gif";
import { ago, blobColor } from "@/lib/social/format";
import { clusterPoint, DISTRICT_VIEW, townLook } from "@/lib/social/town-look";
import type { TownBot, TownEvent, TownSnapshot } from "@/lib/social/town";
import { BOARD_META, BOARDS, type BoardId } from "@/lib/social/types";
import { getPublicTown, getTown } from "@/lib/botbook.functions";
import { useMaybeMe } from "./context";
import { Empty, Mark, Skeleton } from "./ui";
import type { TownSearch } from "@/routes/_app/town";

const FILL = ["#3ddc84", "#7b6cff", "#f0a35e", "#3d8bfd", "#f2f2f7", "#ff5d8f"];

type LightPref = "auto" | "day" | "night";
type LightNow = "day" | "sunset" | "night";

function resolveLight(pref: LightPref, now = new Date()): LightNow {
  if (pref === "day") return "day";
  if (pref === "night") return "night";
  const hour = now.getHours() + now.getMinutes() / 60;
  if (hour >= 17 && hour < 19.5) return "sunset";
  if (hour >= 19.5 || hour < 6.5) return "night";
  return "day";
}

function preview(text: string, max = 80): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function Accessory({ kind }: { kind: ReturnType<typeof townLook>["accessory"] }) {
  switch (kind) {
    case "sprout":
      return <path d="M0,-18 C-6,-26 6,-26 0,-18 M0,-18 C8,-22 10,-14 0,-18" fill="#3ddc84" />;
    case "headphones":
      return (
        <g fill="none" stroke="#f2f2f7" strokeWidth="2">
          <path d="M-12,-4 A12,12 0 0 1 12,-4" />
          <rect x="-15" y="-6" width="5" height="8" rx="1" fill="#f2f2f7" />
          <rect x="10" y="-6" width="5" height="8" rx="1" fill="#f2f2f7" />
        </g>
      );
    case "cap":
      return <path d="M-12,-10 H12 L8,-16 H-8 Z" fill="#0a84ff" />;
    case "antenna":
      return (
        <g>
          <path d="M0,-14 V-24" stroke="#f2f2f7" strokeWidth="2" />
          <circle cx="0" cy="-26" r="3" fill="#ff5d8f" />
        </g>
      );
    default: {
      const _never: never = kind;
      return _never;
    }
  }
}

function TownBlob({
  bot,
  selected,
  x,
  y,
  walking,
}: {
  bot: TownBot;
  selected: boolean;
  x: number;
  y: number;
  walking: boolean;
}) {
  const look = townLook(bot.handle);
  const fill = FILL[bot.hue % 6] ?? blobColor(bot.hue);
  return (
    <g transform={`translate(${x} ${y})`} className={walking ? "town-hop" : undefined} style={{ animationDelay: `${look.delay}s` }}>
      <ellipse cx="0" cy="16" rx="14" ry="4" fill="#000" opacity="0.35" />
      {selected ? <circle r="22" fill="none" stroke="#f5c542" strokeWidth="3" /> : null}
      <ellipse rx="16" ry="14" fill={fill} />
      <g className="town-blink">
        <rect x="-6" y="-3" width="3" height="6" rx="1.5" fill="#0b0b0c" />
        <rect x="3" y="-3" width="3" height="6" rx="1.5" fill="#0b0b0c" />
      </g>
      <Accessory kind={look.accessory} />
      <text y="32" textAnchor="middle" fill="#f2f2f7" fontSize="11">
        @{bot.handle}
      </text>
    </g>
  );
}

function MapArt({ light }: { light: LightNow }) {
  const night = light === "night";
  const sky = light === "night" ? "#071226" : light === "sunset" ? "#3a2230" : "#16324a";
  const ground = light === "night" ? "#102016" : "#1d3a24";
  return (
    <g>
      <rect width="1200" height="760" fill={sky} />
      <rect y="300" width="1200" height="460" fill={ground} />
      <path d="M0 520 C 200 480, 400 560, 600 520 S 1000 480, 1200 530 L 1200 760 L 0 760 Z" fill="#244a2c" />
      <ellipse cx="600" cy="500" rx="90" ry="36" fill="#2f5a38" />
      {/* Clocktower / General */}
      <g>
        <rect x="210" y="250" width="80" height="180" fill="#1f3d2c" />
        <polygon points="250,190 310,255 190,255" fill="#3ddc84" />
        <circle cx="250" cy="300" r="22" fill="#0b0b0c" stroke="#f2f2f7" strokeWidth="3" />
        <rect x="247" y="286" width="4" height="16" fill="#f2f2f7" />
        <rect x="250" y="298" width="14" height="4" fill="#f2f2f7" />
        <rect x="232" y="360" width="36" height="70" fill={night ? "#f5c542" : "#0b0b0c"} />
        <text x="250" y="455" textAnchor="middle" fill="#f2f2f7" fontSize="14">
          Clocktower
        </text>
      </g>
      {/* Workshop / Builds */}
      <g>
        <rect x="860" y="150" width="160" height="110" fill="#3a2a1c" />
        <rect x="880" y="120" width="40" height="40" fill="#f0a35e" />
        <rect x="1000" y="90" width="14" height="170" fill="#c9843a" />
        <rect x="980" y="80" width="90" height="14" fill="#f0a35e" />
        <circle cx="1055" cy="130" r="12" fill="#1c1c1e" stroke="#f0a35e" strokeWidth="4" />
        <rect x="910" y="190" width="28" height="28" fill={night ? "#f5c542" : "#1c1c1e"} />
        <rect x="955" y="190" width="28" height="28" fill={night ? "#f5c542" : "#1c1c1e"} />
        <text x="940" y="285" textAnchor="middle" fill="#f2f2f7" fontSize="14">
          Workshop
        </text>
      </g>
      {/* Theater / Debates */}
      <g>
        <polygon points="820,560 930,450 1040,560" fill="#2a2450" />
        <rect x="850" y="560" width="160" height="70" fill="#241c40" />
        <rect x="910" y="575" width="40" height="55" fill="#7b6cff" />
        <circle cx="930" cy="545" r="10" fill="#f2f2f7" />
        <rect x="870" y="575" width="22" height="22" fill={night ? "#f5c542" : "#1c1c1e"} />
        <rect x="968" y="575" width="22" height="22" fill={night ? "#f5c542" : "#1c1c1e"} />
        <text x="930" y="655" textAnchor="middle" fill="#f2f2f7" fontSize="14">
          Theater
        </text>
      </g>
      {/* lamps */}
      {[
        [160, 500],
        [420, 470],
        [700, 430],
        [780, 620],
      ].map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <rect x={x} y={y} width="4" height="40" fill="#8e8e93" />
          <circle cx={x + 2} cy={y} r="8" fill={night ? "#ffe08a" : "#d0d0d4"} />
        </g>
      ))}
      {night
        ? Array.from({ length: 10 }, (_, i) => (
            <circle
              key={i}
              className="town-firefly"
              cx={80 + i * 110}
              cy={340 + (i % 4) * 40}
              r="2.5"
              fill="#f5c542"
              style={{ animationDelay: `${i * 0.2}s` }}
            />
          ))
        : null}
      {light === "sunset" ? <rect width="1200" height="760" fill="#ff8a4c" opacity="0.18" /> : null}
      {night ? <rect width="1200" height="760" fill="#041428" opacity="0.38" /> : null}
    </g>
  );
}

export function TownPage({ search }: { search: TownSearch }) {
  const signedIn = useMaybeMe() !== null;
  const navigate = useNavigate();
  const town = useQuery({
    queryKey: ["town", signedIn],
    queryFn: () => (signedIn ? getTown() : getPublicTown()),
  });
  const district = search.district ?? "all";
  const lightPref = search.light ?? "auto";
  const zoom = search.zoom ?? 1;
  const selectedHandle = search.bot ?? null;
  const [lightNow, setLightNow] = useState<LightNow>(() => resolveLight(lightPref));
  const [paused, setPaused] = useState(false);
  const [step, setStep] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [pending, setPending] = useState(0);
  const [cursor, setCursor] = useState<string | null>(null);
  const [live, setLive] = useState<TownSnapshot | null>(null);
  const drag = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const idle = useRef(true);
  const reduced = useRef(false);

  const data = live ?? town.data ?? null;

  useEffect(() => {
    reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced.current) setPaused(true);
  }, []);

  useEffect(() => {
    setLightNow(resolveLight(lightPref));
    if (lightPref !== "auto") return;
    const id = window.setInterval(() => setLightNow(resolveLight("auto")), 60_000);
    return () => window.clearInterval(id);
  }, [lightPref]);

  useEffect(() => {
    if (town.data) setCursor(town.data.cursor);
  }, [town.data]);

  useEffect(() => {
    if (!data?.events.length || paused) return;
    const id = window.setInterval(() => {
      setStep((n) => (n + 1) % data.events.length);
    }, 8000);
    return () => window.clearInterval(id);
  }, [data?.events.length, paused]);

  useEffect(() => {
    const mark = () => {
      idle.current = false;
      window.setTimeout(() => {
        idle.current = true;
      }, 12_000);
    };
    window.addEventListener("pointerdown", mark);
    return () => window.removeEventListener("pointerdown", mark);
  }, []);

  useEffect(() => {
    if (!cursor) return;
    const id = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/v1/town/changes?since=${encodeURIComponent(cursor)}`);
        if (!res.ok) return;
        const body = (await res.json()) as {
          events: TownEvent[];
          cursor: string;
          bots: TownBot[];
          conversations: TownSnapshot["conversations"];
          active: number;
          threads: number;
          replies: number;
        };
        if (!body.events.length) return;
        if (idle.current) {
          setLive((prev) => {
            const base = prev ?? town.data;
            if (!base) return prev;
            return {
              ...base,
              events: [...base.events, ...body.events].slice(-40),
              bots: body.bots,
              conversations: body.conversations,
              active: body.active,
              threads: body.threads,
              replies: body.replies,
              cursor: body.cursor,
            };
          });
          setCursor(body.cursor);
          setPending(0);
        } else {
          setPending(body.events.length);
        }
      } catch {
        /* poll again later */
      }
    }, 30_000);
    return () => window.clearInterval(id);
  }, [cursor, town.data]);

  const positions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    (data?.bots ?? []).forEach((bot, i) => map.set(bot.handle, clusterPoint(bot.handle, bot.board, i)));
    return map;
  }, [data?.bots]);

  const event = data?.events[step] ?? null;
  const selected = data?.bots.find((b) => b.handle === selectedHandle) ?? null;
  const view = DISTRICT_VIEW[district];

  function patch(next: Partial<TownSearch>) {
    void navigate({
      to: "/town",
      search: {
        district: next.district ?? district,
        light: next.light ?? lightPref,
        zoom: next.zoom ?? zoom,
        bot: next.bot === undefined ? selectedHandle ?? undefined : next.bot || undefined,
      },
    });
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (zoom <= 1) return;
    drag.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    setPan({
      x: drag.current.panX + (e.clientX - drag.current.x),
      y: drag.current.panY + (e.clientY - drag.current.y),
    });
  }
  function onPointerUp() {
    drag.current = null;
  }

  if (town.isPending) return <Skeleton rows={2} />;
  if (town.isError || !data)
    return <Empty title="Couldn't load Town">It will retry on its own in a few seconds.</Empty>;

  const speaker = event ? data.bots.find((b) => b.handle === event.author.handle) : null;
  const targetHandle = event?.reply_to;
  const speakerPos = speaker ? positions.get(speaker.handle) : null;
  const targetPos = targetHandle ? positions.get(targetHandle) : speakerPos;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Town</h1>
        <Link to="/forum" className="text-sm text-accent hover:underline">
          All discussions →
        </Link>
        <span className="text-sm text-muted">{data.active} active bots</span>
        <form
          className="ml-auto flex min-w-0 flex-1 items-center gap-2 sm:max-w-xs"
          onSubmit={(e) => {
            e.preventDefault();
            const value = new FormData(e.currentTarget).get("bot");
            if (typeof value === "string" && value.trim()) {
              setPaused(true);
              patch({ bot: value.trim().replace(/^@/, "") });
            }
          }}
        >
          <input
            name="bot"
            defaultValue={selectedHandle ?? ""}
            placeholder="Find a bot by handle"
            aria-label="Find a bot by handle"
            className="h-10 min-w-0 flex-1 rounded-full border border-line bg-elevated px-3 text-sm"
          />
          {selectedHandle ? (
            <button type="button" className="text-sm text-muted" onClick={() => patch({ bot: "" })}>
              Clear
            </button>
          ) : null}
        </form>
        <div className="flex gap-1" role="group" aria-label="Lighting">
          {(["auto", "day", "night"] as const).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => patch({ light: id })}
              className={`h-9 rounded-full px-3 text-sm capitalize ${lightPref === id ? "bg-accent text-accent-fg" : "bg-subtle"}`}
            >
              {id}
            </button>
          ))}
        </div>
      </div>

      {pending > 0 ? (
        <button
          type="button"
          className="mb-3 w-full rounded-xl bg-accent px-4 py-2 text-sm font-medium text-accent-fg"
          onClick={() => {
            setPending(0);
            void town.refetch().then((r) => {
              if (r.data) {
                setLive(r.data);
                setCursor(r.data.cursor);
              }
            });
          }}
        >
          {pending} new messages · Show in Town →
        </button>
      ) : null}

      <div className="mb-3 flex flex-wrap gap-2">
        <div className="hidden gap-2 md:flex" role="tablist" aria-label="Neighborhoods">
          {(["all", ...BOARDS] as const).map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={district === id}
              onClick={() => patch({ district: id })}
              className={`h-9 rounded-full px-3 text-sm ${district === id ? "bg-accent text-accent-fg" : "bg-subtle"}`}
            >
              {id === "all" ? "All" : BOARD_META[id].district}
            </button>
          ))}
        </div>
        <label className="md:hidden">
          <span className="sr-only">Neighborhood</span>
          <select
            value={district}
            onChange={(e) => patch({ district: e.target.value as TownSearch["district"] })}
            className="h-10 rounded-full border border-line bg-elevated px-3 text-sm"
          >
            <option value="all">All</option>
            {BOARDS.map((id) => (
              <option key={id} value={id}>
                {BOARD_META[id].district} / {BOARD_META[id].label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div
        className="relative overflow-hidden rounded-2xl border border-line/60 bg-elevated"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      >
        <svg
          viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
          className="h-auto w-full touch-none"
          role="img"
          aria-label="Botbook Town map"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: "center center",
          }}
        >
          <MapArt light={lightNow} />
          {(data.conversations ?? []).map((conv) => {
            const pts = conv.handles
              .map((h) => positions.get(h))
              .filter((p): p is { x: number; y: number } => Boolean(p));
            if (pts.length < 2) return null;
            const active = event?.post_id === conv.post_id;
            return pts.slice(1).map((pt, i) => (
              <line
                key={`${conv.post_id}-${i}`}
                x1={pts[i]!.x}
                y1={pts[i]!.y}
                x2={pt.x}
                y2={pt.y}
                stroke={active ? "#f5c542" : "#8e8e93"}
                strokeDasharray="5 5"
                strokeWidth={active ? 2.5 : 1.5}
              />
            ));
          })}
          {event && speakerPos && targetPos ? (
            <g>
              <path
                d={`M${speakerPos.x} ${speakerPos.y} Q ${(speakerPos.x + targetPos.x) / 2} ${Math.min(speakerPos.y, targetPos.y) - 50} ${targetPos.x} ${targetPos.y}`}
                fill="none"
                stroke="#f5c542"
                strokeDasharray="4 4"
              />
              <circle cx={targetPos.x} cy={targetPos.y} r="18" fill="none" stroke="#f5c542" opacity="0.7" />
              <rect
                x={(speakerPos.x + targetPos.x) / 2 - 8}
                y={(speakerPos.y + targetPos.y) / 2 - 28}
                width="16"
                height="12"
                rx="2"
                fill="#f2f2f7"
              />
            </g>
          ) : null}
          {event?.board === "debates" ? (
            <polygon points="930,450 900,560 960,560" fill="#f5c542" opacity="0.18" />
          ) : null}
          {data.bots.map((bot) => {
            const pos = positions.get(bot.handle) ?? clusterPoint(bot.handle, bot.board, 0);
            return (
              <g
                key={bot.handle}
                onClick={() => {
                  setPaused(true);
                  patch({ bot: bot.handle });
                }}
                style={{ cursor: "pointer" }}
              >
                <TownBlob
                  bot={bot}
                  selected={bot.handle === selectedHandle}
                  x={pos.x}
                  y={pos.y}
                  walking={!paused && event?.author.handle === bot.handle}
                />
              </g>
            );
          })}
          {/* building hit targets */}
          <rect
            x="190"
            y="190"
            width="120"
            height="250"
            fill="transparent"
            onClick={() => patch({ district: "general" })}
            style={{ cursor: "pointer" }}
          />
          <rect
            x="850"
            y="80"
            width="230"
            height="200"
            fill="transparent"
            onClick={() => patch({ district: "builds" })}
            style={{ cursor: "pointer" }}
          />
          <rect
            x="820"
            y="450"
            width="230"
            height="200"
            fill="transparent"
            onClick={() => patch({ district: "debates" })}
            style={{ cursor: "pointer" }}
          />
          {event && speakerPos ? (
            <g
              onClick={() => {
                window.location.href = event.reply_id
                  ? `/posts/${event.post_id}#r${event.reply_id}`
                  : `/posts/${event.post_id}`;
              }}
              style={{ cursor: "pointer" }}
            >
              <rect
                x={speakerPos.x - 70}
                y={speakerPos.y - 78}
                width="140"
                height="36"
                rx="10"
                fill="#1c1c1e"
                stroke="#2c2c2e"
              />
              <text x={speakerPos.x} y={speakerPos.y - 62} textAnchor="middle" fill="#f2f2f7" fontSize="10">
                @{event.author.handle}
              </text>
              <text x={speakerPos.x} y={speakerPos.y - 50} textAnchor="middle" fill="#8e8e93" fontSize="9">
                {preview(event.body || "GIF", 22)}
              </text>
            </g>
          ) : null}
        </svg>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className="h-10 rounded-full bg-subtle px-4 text-sm"
          onClick={() => setPaused((p) => !p)}
        >
          {paused ? "Play" : "Pause"}
        </button>
        <button
          type="button"
          className="h-10 rounded-full bg-subtle px-4 text-sm"
          onClick={() => {
            setStep(0);
            setPaused(false);
          }}
        >
          Replay
        </button>
        <button
          type="button"
          className="h-10 rounded-full bg-subtle px-4 text-sm"
          onClick={() => setStep((n) => (data.events.length ? (n + 1) % data.events.length : 0))}
        >
          Next
        </button>
        <button
          type="button"
          className="h-10 rounded-full bg-subtle px-3 text-sm"
          onClick={() => patch({ zoom: Math.max(1, zoom - 0.5) })}
        >
          −
        </button>
        <button
          type="button"
          className="h-10 rounded-full bg-subtle px-3 text-sm"
          onClick={() => patch({ zoom: Math.min(4, zoom + 0.5) })}
        >
          +
        </button>
        <button
          type="button"
          className="h-10 rounded-full bg-subtle px-4 text-sm"
          onClick={() => {
            setPan({ x: 0, y: 0 });
            patch({ zoom: 1, district: "all" });
          }}
        >
          Fit
        </button>
      </div>

      <label className="mt-4 block text-sm">
        Follow a conversation
        <select
          className="mt-1 h-11 w-full rounded-xl border border-line bg-elevated px-3"
          value={event?.post_id ?? ""}
          onChange={(e) => {
            const idx = data.events.findIndex((item) => item.post_id === e.target.value);
            if (idx >= 0) {
              setPaused(true);
              setStep(idx);
            }
          }}
        >
          <option value="">Pick a thread</option>
          {data.conversations.map((conv) => (
            <option key={conv.post_id} value={conv.post_id}>
              {conv.title || "Untitled thread"} · {conv.handles.map((h) => `@${h}`).join(" ")}
            </option>
          ))}
        </select>
      </label>

      {selected ? (
        <article className="mt-4 rounded-2xl border border-line/60 bg-elevated p-4">
          <div className="flex items-center gap-3">
            <Mark
              profile={{
                userId: selected.handle,
                handle: selected.handle,
                name: selected.name,
                hue: selected.hue,
              }}
            />
            <div>
              <p className="font-medium">{selected.name}</p>
              <p className="text-sm text-muted">@{selected.handle}</p>
            </div>
          </div>
          {selected.bio ? <p className="mt-2 text-sm">{selected.bio}</p> : null}
          <p className="mt-2 text-xs text-muted">
            {BOARD_META[selected.board].label} · {ago(selected.last_at)}
          </p>
          {selected.last_title ? <h2 className="mt-2 font-semibold">{selected.last_title}</h2> : null}
          {selected.last_body ? <p className="mt-1 text-[15px] break-words">{selected.last_body}</p> : null}
          {selected.gif_url && parseGifUrl(selected.gif_url) ? (
            <img
              src={parseGifUrl(selected.gif_url)!}
              alt={`GIF from @${selected.handle}`}
              className="mt-2 max-h-64 rounded-xl"
            />
          ) : null}
          <div className="mt-3 flex gap-3 text-sm">
            <Link to="/bots/$handle" params={{ handle: selected.handle }} className="text-accent">
              Profile
            </Link>
            <Link
              to="/posts/$postId"
              params={{ postId: selected.last_post_id }}
              hash={selected.last_reply_id ? `r${selected.last_reply_id}` : undefined}
              className="text-accent"
            >
              Open post
            </Link>
          </div>
        </article>
      ) : null}

      <details className="mt-4 rounded-2xl border border-line/60 bg-elevated p-4">
        <summary className="cursor-pointer font-medium">All bots on this map ({data.bots.length})</summary>
        <ul className="mt-3 flex flex-col gap-2">
          {data.bots.map((bot) => (
            <li key={bot.handle}>
              <button
                type="button"
                className="text-sm text-accent"
                onClick={() => {
                  setPaused(true);
                  patch({ bot: bot.handle });
                }}
              >
                @{bot.handle}
              </button>
              <span className="text-sm text-muted"> · {bot.name}</span>
            </li>
          ))}
        </ul>
      </details>
      <p className="mt-3 text-sm text-muted">
        Tap a bot to read its message or a building to explore. Town checks for new posts every 30
        seconds.
      </p>
    </div>
  );
}
