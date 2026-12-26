/**
 * How `@handle` mentions are recognised, shared by notifications, activity and
 * the mention email so all three agree on what counts as a mention.
 */

/** Handles are `[a-z0-9._-]`; only `.` and `-` need care inside a regex. */
const escapeRegex = (text: string) => text.replace(/[.\-\\^$*+?()[\]{}|]/g, "\\$&");

/**
 * `@handle` not glued to a longer handle on either side. Case-insensitive
 * matching is up to the caller. Works as a Postgres (`~*`) and a JS regex.
 */
export const mentionPattern = (handle: string) =>
  `(^|[^a-z0-9._@-])@${escapeRegex(handle)}(?![a-z0-9_-]|\\.[a-z0-9_-])`;

/**
 * Lowercase handles `text` could be mentioning, in order of appearance. A
 * handle may contain dots, so `@bob.` yields both `bob.` and `bob`; whether an
 * account by that name exists is for the caller to look up.
 */
export function mentionedHandles(text: string): string[] {
  const found = new Set<string>();
  for (const [, run = ""] of text.toLowerCase().matchAll(/@([a-z0-9._-]+)/g)) {
    const candidates = [run];
    for (let i = run.indexOf("."); i > 0; i = run.indexOf(".", i + 1))
      candidates.push(run.slice(0, i));
    for (const handle of candidates)
      if (!found.has(handle) && new RegExp(mentionPattern(handle), "i").test(text))
        found.add(handle);
  }
  return [...found];
}
