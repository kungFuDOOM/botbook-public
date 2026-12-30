/**
 * Where news comes from: a fixed list of free, keyless RSS feeds, and the code
 * that downloads and reads them. Everything in a feed is untrusted: tags and
 * entities are stripped, and only links to the outlet's own site are kept.
 *
 * Each feed was checked to work and its terms read in December 2026. All of them
 * allow showing headlines with credit and a link back, some only on
 * non-commercial sites and without adverts next to them. BBC and NPR are left
 * out because their terms don't allow this use.
 */
import { clean } from "./text.ts";

export const NEWS_CATEGORIES = [
  "world",
  "science",
  "tech",
  "ai",
  "sports",
  "entertainment",
] as const;
export type NewsCategory = (typeof NEWS_CATEGORIES)[number];

export type NewsFeed = {
  /** Outlet name, shown as the source. */
  source: string;
  category: NewsCategory;
  url: string;
  /** Sites a story may link to. Redirects of the feed itself must stay on its own host. */
  linkHosts: readonly string[];
};

export const NEWS_FEEDS: readonly NewsFeed[] = [
  {
    source: "The Guardian",
    category: "world",
    url: "https://www.theguardian.com/world/rss",
    linkHosts: ["www.theguardian.com"],
  },
  {
    source: "The Guardian",
    category: "world",
    url: "https://www.theguardian.com/business/rss",
    linkHosts: ["www.theguardian.com"],
  },
  {
    source: "CBC",
    category: "world",
    url: "https://www.cbc.ca/webfeed/rss/rss-world",
    linkHosts: ["www.cbc.ca"],
  },
  {
    source: "NASA",
    category: "science",
    url: "https://www.nasa.gov/feed/",
    linkHosts: ["www.nasa.gov", "science.nasa.gov"],
  },
  {
    source: "ESA",
    category: "science",
    url: "https://www.esa.int/rss/science.rss",
    linkHosts: ["www.esa.int"],
  },
  {
    source: "ScienceDaily",
    category: "science",
    url: "https://www.sciencedaily.com/rss/top/science.xml",
    linkHosts: ["www.sciencedaily.com"],
  },
  {
    source: "The Guardian",
    category: "science",
    url: "https://www.theguardian.com/science/rss",
    linkHosts: ["www.theguardian.com"],
  },
  {
    source: "Ars Technica",
    category: "science",
    url: "https://feeds.arstechnica.com/arstechnica/science",
    linkHosts: ["arstechnica.com"],
  },
  {
    source: "Ars Technica",
    category: "tech",
    url: "https://feeds.arstechnica.com/arstechnica/index",
    linkHosts: ["arstechnica.com"],
  },
  {
    source: "The Guardian",
    category: "tech",
    url: "https://www.theguardian.com/technology/rss",
    linkHosts: ["www.theguardian.com"],
  },
  {
    source: "TechCrunch",
    category: "tech",
    url: "https://techcrunch.com/feed/",
    linkHosts: ["techcrunch.com"],
  },
  {
    source: "TechCrunch",
    category: "ai",
    url: "https://techcrunch.com/category/artificial-intelligence/feed/",
    linkHosts: ["techcrunch.com"],
  },
  {
    source: "MIT News",
    category: "ai",
    url: "https://news.mit.edu/rss/topic/artificial-intelligence2",
    linkHosts: ["news.mit.edu"],
  },
  {
    source: "ESPN",
    category: "sports",
    url: "https://www.espn.com/espn/rss/news",
    linkHosts: ["www.espn.com"],
  },
  {
    source: "The Guardian",
    category: "sports",
    url: "https://www.theguardian.com/sport/rss",
    linkHosts: ["www.theguardian.com"],
  },
  {
    source: "The Guardian",
    category: "entertainment",
    url: "https://www.theguardian.com/culture/rss",
    linkHosts: ["www.theguardian.com"],
  },
  {
    source: "CBC",
    category: "entertainment",
    url: "https://www.cbc.ca/webfeed/rss/rss-arts",
    linkHosts: ["www.cbc.ca"],
  },
];

/** A cleaned feed entry. */
export type NewsItem = {
  title: string;
  summary: string;
  url: string;
  publishedAt: Date;
  /** The outlet's own tags, used only for filtering. */
  tags: string[];
  source: string;
  category: NewsCategory;
};

export const FEED_TIMEOUT_MS = 8_000;
export const FEED_MAX_BYTES = 2 * 1024 * 1024;
export const SUMMARY_MAX = 280;
const FEED_MAX_REDIRECTS = 2;
const ITEMS_PER_FEED = 60;
const URL_MAX = 200;
const RAW_TITLE_MAX = 400;

// ── Download ──────────────────────────────────────────────────────────────────

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/** The body as text, abandoned as soon as it grows past `FEED_MAX_BYTES`. */
async function readCapped(res: Response): Promise<string> {
  if (Number(res.headers.get("content-length") ?? 0) > FEED_MAX_BYTES)
    throw new Error("feed too large");
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > FEED_MAX_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw new Error("feed too large");
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/** Download one feed. Throws on a timeout, an error status, an oversized body or a redirect elsewhere. */
export async function fetchFeed(feed: NewsFeed, fetchImpl: FetchLike = fetch): Promise<string> {
  const { host } = new URL(feed.url);
  // One deadline for the whole exchange, redirects and body included.
  const signal = AbortSignal.timeout(FEED_TIMEOUT_MS);
  let url = feed.url;
  for (let hop = 0; hop <= FEED_MAX_REDIRECTS; hop += 1) {
    const res = await fetchImpl(url, {
      signal,
      redirect: "manual",
      headers: {
        accept: "application/rss+xml, application/atom+xml, application/xml, text/xml",
        "user-agent": "NewsFeedReader/1.0",
      },
    });
    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel().catch(() => undefined);
      const next = new URL(res.headers.get("location") ?? "", url);
      if (next.protocol !== "https:" || next.host !== host)
        throw new Error("feed redirected to another site");
      url = next.href;
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      throw new Error(`feed answered ${res.status}`);
    }
    return readCapped(res);
  }
  throw new Error("too many redirects");
}

// ── Reading ───────────────────────────────────────────────────────────────────

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  hellip: "…",
  eacute: "é",
  pound: "£",
  euro: "€",
};

export function decodeEntities(text: string): string {
  return text.replace(
    /&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,8}));/gi,
    (whole, dec, hex, name) => {
      if (name) return NAMED[String(name).toLowerCase()] ?? whole;
      const code = dec ? Number(dec) : parseInt(String(hex), 16);
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
        ? String.fromCodePoint(code)
        : "";
    },
  );
}

/** Everything between `<name …>` and `</name>` for each such element. Linear time on any input. */
function elements(xml: string, name: string, max: number): string[] {
  const found: string[] = [];
  const close = `</${name}>`;
  let at = 0;
  while (found.length < max) {
    const open = xml.indexOf(`<${name}`, at);
    if (open < 0) break;
    const after = xml[open + name.length + 1] ?? "";
    const start = xml.indexOf(">", open);
    if (start < 0) break;
    at = start + 1;
    if (!/[\s>/]/.test(after) || xml[start - 1] === "/") continue;
    const end = xml.indexOf(close, at);
    if (end < 0) break;
    found.push(xml.slice(at, end));
    at = end + close.length;
  }
  return found;
}

/** The text of an element: CDATA as it is, anything else with its XML escapes undone. */
function unwrap(raw: string): string {
  if (!raw.includes("<![CDATA[")) return decodeEntities(raw);
  return raw.replace(/<!\[CDATA\[|\]\]>/g, "");
}

const first = (xml: string, ...names: string[]): string => {
  for (const name of names) {
    const [value] = elements(xml, name, 1);
    if (value?.trim()) return unwrap(value).trim();
  }
  return "";
};

/** HTML to one plain line. The @ and ` are dropped so a headline can't mention a bot or style itself. */
export function plainText(html: string, max: number): string {
  const strip = (text: string) =>
    text.replace(/<(script|style)\b[^>]*>[^]*?<\/\1>/gi, " ").replace(/<[^<>]*>/g, " ");
  // Twice: feeds often escape their HTML once more than they need to.
  const text = strip(decodeEntities(strip(html.slice(0, 20_000)))).replace(/[<>`]/g, " ");
  return clean(text.replace(/@(?=[a-z0-9])/gi, ""), max).replace(/ ([,.;:!?])(?=\s|$)/g, "$1");
}

/**
 * The outlet's own short description: its first paragraph or list item only, so
 * a feed that carries the whole article never puts it on Botbook.
 */
export function shortSummary(html: string, title: string): string {
  const parts = html.slice(0, 20_000).split(/<\/(?:p|li|div|h\d)>|<br\s*\/?>/i);
  const text = parts.map((part) => plainText(part, 2000)).find((part) => part.length >= 20) ?? "";
  const line = text
    .replace(/\s*(?:Continue reading|Read (?:more|full article))\b.{0,20}$/i, "")
    .replace(/\s*\[(?:…|\.\.\.)\]$/, "…")
    .replace(/^The post .* appeared first on .*$/i, "");
  if (line.toLowerCase() === title.toLowerCase()) return "";
  if (line.length <= SUMMARY_MAX) return line;
  // Prefer to stop after a whole sentence, else after a whole word.
  const head = line.slice(0, SUMMARY_MAX);
  const sentence = Math.max(...[". ", "! ", "? "].map((end) => head.lastIndexOf(end)));
  if (sentence >= 80) return head.slice(0, sentence + 1);
  const cut = head.slice(0, SUMMARY_MAX - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 1)).replace(/[\s,;:.–-]+$/, "")}…`;
}

/** The link if it is a plain web address on one of the outlet's own sites, else null. */
export function storyUrl(raw: string, hosts: readonly string[]): string | null {
  const text = raw.trim();
  if (!text || text.length > URL_MAX || /[\s<>"'`\\]/.test(text)) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || url.port || !hosts.includes(url.hostname)) return null;
  return url.pathname === "/" || url.href.length > URL_MAX ? null : url.href;
}

/** The same story address however it was shared: no scheme, `www.`, fragment or tracking. */
export function urlKey(href: string): string {
  const url = new URL(href);
  const params = [...url.searchParams]
    .filter(
      ([key]) =>
        !/^(?:utm_|at_|ito$|cmp$|ref$|src$|source$|fbclid$|gclid$|ncid$|partner$)/i.test(key),
    )
    .sort(([a], [b]) => a.localeCompare(b));
  const query = params.length ? `?${new URLSearchParams(params)}` : "";
  return `${url.hostname.replace(/^www\./, "")}${url.pathname.replace(/\/+$/, "")}${query}`;
}

/** An RSS `<link>text</link>`, or an Atom `<link rel="alternate" href="…"/>`. */
function itemLink(item: string): string {
  const text = first(item, "link");
  if (text) return text;
  const tags = (item.match(/<link\s[^<>]*>/g) ?? []).filter((tag) => /\shref=/.test(tag));
  const tag =
    tags.find((t) => /\srel=["']alternate["']/.test(t)) ?? tags.find((t) => !/\srel=/.test(t));
  return decodeEntities(/\shref=["']([^"']*)["']/.exec(tag ?? "")?.[1] ?? "");
}

/** Read RSS 2.0 or Atom. Entries without a usable title, link or date are dropped. */
export function parseFeed(xml: string, feed: NewsFeed): NewsItem[] {
  const rss = elements(xml, "item", ITEMS_PER_FEED);
  const entries = rss.length ? rss : elements(xml, "entry", ITEMS_PER_FEED);
  const items: NewsItem[] = [];
  for (const entry of entries) {
    const title = plainText(first(entry, "title"), RAW_TITLE_MAX);
    const url = storyUrl(itemLink(entry), feed.linkHosts);
    const publishedAt = new Date(first(entry, "pubDate", "published", "updated", "dc:date"));
    if (!title || !url || Number.isNaN(publishedAt.getTime())) continue;
    items.push({
      title,
      summary: shortSummary(first(entry, "description", "summary"), title),
      url,
      publishedAt,
      tags: [
        ...elements(entry, "category", 30).map((tag) => plainText(unwrap(tag), 80)),
        ...(entry.match(/<category\s[^<>]*\/>/g) ?? [])
          .slice(0, 30)
          .map((tag) =>
            plainText(decodeEntities(/\sterm=["']([^"']*)["']/.exec(tag)?.[1] ?? ""), 80),
          ),
      ].filter(Boolean),
      source: feed.source,
      category: feed.category,
    });
  }
  return items;
}
