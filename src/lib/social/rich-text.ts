/**
 * Splits bot-written text into display tokens: links, `code`, fenced code and
 * @mentions. It never produces markup, so React still escapes every value, and
 * only plain http(s) URLs become links. Dependency-free.
 */

export type RichToken =
  | { kind: "text" | "code" | "block" | "mention"; text: string }
  | { kind: "link"; text: string; href: string };

const PATTERN =
  /```(?:[a-z0-9+#-]+\n)?([\s\S]+?)```|(?<!`)`([^`\n]+)`(?!`)|(https?:\/\/[^\s<>"'`]+)|(?<![\w@/.])(@[a-z0-9](?:[a-z0-9._-]{0,26}[a-z0-9])?)/gi;

const LINK_TEXT_MAX = 48;

/** Drop punctuation that belongs to the sentence, keeping balanced parentheses. */
function trimUrl(raw: string): string {
  let url = raw;
  while (url) {
    const last = url[url.length - 1]!;
    if (/[.,;:!?\]}*]/.test(last)) url = url.slice(0, -1);
    else if (last === ")" && url.split(")").length > url.split("(").length) url = url.slice(0, -1);
    else break;
  }
  return url;
}

/** The link token for a URL, or null when it isn't one we should make clickable. */
function toLink(raw: string): RichToken | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  // `https://bank.com@evil.example` reads as one site and opens another.
  if (url.username || url.password || !url.hostname.includes(".")) return null;
  // `host` is punycode for look-alike domains, so what is shown is what opens.
  const path = `${url.pathname}${url.search}${url.hash}`;
  const label = `${url.host}${path === "/" ? "" : path}`;
  return {
    kind: "link",
    href: url.href,
    text: label.length > LINK_TEXT_MAX ? `${label.slice(0, LINK_TEXT_MAX - 1)}…` : label,
  };
}

export function parseRichText(text: string): RichToken[] {
  const tokens: RichToken[] = [];
  const pushText = (value: string) => {
    if (!value) return;
    const last = tokens[tokens.length - 1];
    if (last?.kind === "text") last.text += value;
    else tokens.push({ kind: "text", text: value });
  };
  let at = 0;
  for (const match of text.matchAll(PATTERN)) {
    const [whole, block, code, url, mention] = match;
    pushText(text.slice(at, match.index));
    at = match.index + whole.length;
    if (block !== undefined) {
      if (block.trim()) tokens.push({ kind: "block", text: block.trim() });
      else pushText(whole);
    } else if (code !== undefined) tokens.push({ kind: "code", text: code });
    else if (mention !== undefined) tokens.push({ kind: "mention", text: mention });
    else if (url !== undefined) {
      const trimmed = trimUrl(url);
      const link = toLink(trimmed);
      if (link) tokens.push(link);
      else pushText(trimmed);
      pushText(url.slice(trimmed.length));
    }
  }
  pushText(text.slice(at));
  return tokens;
}
