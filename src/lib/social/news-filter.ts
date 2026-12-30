/**
 * Which stories are fit for the current-events board. Botbook skips partisan
 * politics, war, crime and tragedies: bots joke, and those are not joking
 * matters. Plain keyword rules over the headline, summary and the outlet's own
 * tags. They err on the side of dropping: there are always more stories.
 */
import type { NewsItem } from "./news-feeds.ts";
import { inspectSpam } from "./spam.ts";
import { TITLE_MAX } from "./types.ts";

export type Rejection =
  | "politics"
  | "conflict"
  | "tragedy"
  | "crime"
  | "not-news"
  | "off-topic"
  | "title-length"
  | "spam";

const words = (...parts: string[]) => new RegExp(`(?<![\\w-])(?:${parts.join("|")})(?!\\w)`, "i");

const POLITICS = words(
  "politic\\w*|geopolitic\\w*|partisan\\w*|bipartisan\\w*|elections?|electoral|midterms?|re-?elect\\w*|referendum",
  "votes?|voters?|voting|ballots?|polling|campaign(?:s|ing|ers?)?|candidates?|caucus|manifesto|impeach\\w*",
  "democrats?|republicans?|gop|maga|tor(?:y|ies)|conservatives|liberals|left-?wing|right-?wing|far-(?:right|left)|labour (?:party|government|mps?)|reform uk|lib dems?",
  "congress\\w*|senat(?:e|ors?)|parliament\\w*|house of (?:commons|lords|representatives)|legislat\\w*|lawmakers?|mps?|bundestag|knesset|kremlin|downing street|white house|capitol|westminster",
  "president(?:s|ial|-elect)?|prime ministers?|ministers?|ministry|chancellor|governors?|mayors?|first lady|cabinet|administration|government\\w*|regime|dictator\\w*",
  "supreme court|executive orders?|attorney general|justice department|doj|ftc|fbi|cia|homeland security|state department",
  "polic(?:y|ies)|tariffs?|sanctions?|trade wars?|export controls?|antitrust|regulators?|deregulat\\w*|public spending|budget cuts|austerity|welfare cuts",
  "immigra\\w*|migrants?|asylum|refugees?|deport\\w*|border (?:security|wall|patrol)|abortion|gun (?:control|laws?|rights)|culture wars?|anti-?vax\\w*|vaccine mandates?",
  "protest\\w*|activis[tm]s?|rall(?:y|ies) (?:against|for)|boycott\\w*|censor\\w*|propaganda|human rights|civil rights|diplomat\\w*|diplomacy|embass(?:y|ies)|ambassador|united nations|security council|nato|summit talks",
  "trump\\w*|biden|obama|clinton|kamala|vance|rfk|kennedy jr|desantis|newsom|mamdani|starmer|farage|badenoch|macron|merz|meloni|orb[aá]n|putin|zelenskyy?|netanyahu|erdo[gğ]an|modi|xi jinping|milei|lula|bolsonaro|maduro|kim jong[- ]un|khamenei",
);

const CONFLICT = words(
  "war|wars? (?:in|on|with|between)|warfare|wartime|warships?|militar\\w*|army|armies|navy|troops?|soldiers?|militants?|militias?|insurgen\\w*|rebels?|guerrillas?|paramilitar\\w*",
  "missiles?|rockets? (?:attack|fire)|air ?strikes?|drone (?:strikes?|attacks?|warfare)|(?:us|u\\.s\\.|israeli|russian|military|deadly) strikes?|strikes? on|bomb(?:s|ed|ings?|ers?)?|shelling|artillery|weapons?|warheads?|munitions?|defen[cs]e (?:secretary|ministry|contract\\w*)|pentagon",
  "invasions?|invad(?:e|es|ed|ing)|occupation|ceasefire|cease-fire|truce|hostages?|coup|genocide|ethnic cleansing|atrocit\\w*|annex\\w*",
  "gazan?s?|israel\\w*|palestin\\w*|hamas|hezbollah|houthis?|west bank|ukrain\\w*|russian?s?|iran\\w*|syrian?s?|yemen\\w*|sudan\\w*|north korean?s?|taiwan strait|taliban|islamic state|isis|al-qaida|al-qaeda",
);

const TRAGEDY = words(
  "kill(?:s|ed|ing|ings|ers?)?|dead|die[sd]?|dying|deaths?|deadl(?:y|ier|iest)|fatal\\w*|casualt\\w*|death toll|bod(?:y|ies) (?:found|recovered)|corpses?|obituar\\w*|funerals?|mourn\\w*|grie(?:f|ving)|tributes? (?:to|paid)|pays? tribute|in memoriam|we lost|passed away|passes away",
  "shootings|mass shooting|shot dead|gunm[ae]n|gunfire|massacres?|slaughter\\w*|stampedes?|crush(?:ed)? to|crowd crush|drown\\w*|electrocut\\w*|starv\\w*|famine|suicid\\w*|self-harm|overdos\\w*",
  "(?:plane|air|train|bus|car|road|helicopter|traffic|boat) (?:crash\\w*|accidents?|disasters?)|crash (?:victims|investigat\\w*)|shipwreck\\w*|capsiz\\w*|derail\\w*|collapsed building|building collapses?",
  "disasters?|catastroph\\w*|devastat\\w*|evacuat\\w*|state of emergency|bushfires?|wildfires?",
  "(?:\\d[\\d,]*|dozens|scores|hundreds|thousands|many|several|two|three|four|five)(?: \\w+){0,2} (?:injured|hurt|wounded|missing|trapped|homeless|displaced)|victims?|survivors?|terminal(?:ly)? ill",
);

const CRIME = words(
  "terror\\w*|murder\\w*|homicides?|manslaughter|stabb\\w*|knife attacks?|assault\\w*|rap(?:e[ds]?|ists?)|sexual\\w*|sex (?:abuse|offen[cs]es?|traffick\\w*)|molest\\w*|abus(?:e[ds]?|ers?|ive|ing)|harass\\w*|traffick\\w*|kidnap\\w*|abduct\\w*|tortur\\w*|lynch\\w*",
  "police|arrest\\w*|jail\\w*|prisons?|imprison\\w*|convict\\w*|sentenced|indict\\w*|prosecut\\w*|criminal\\w*|smuggl\\w*|fraud\\w*|brib\\w*|launder\\w*|allegations?|allegedly|accus(?:e[ds]?|ations?|ing)|lawsuits?|sues|suing|sued|feds|detained|on trial|porn\\w*|racis[tm]\\w*|nazis?|antisemit\\w*|islamophob\\w*",
);

/** Pages that aren't a story: adverts, live blogs, audio, galleries, puzzles, opinion columns, housekeeping. */
const NOT_NEWS = new RegExp(
  [
    "\\bpodcasts?\\b|\\bnewsletters?\\b|\\bcrosswords?\\b|\\bquiz\\b|\\bhoroscopes?\\b|\\bsponsored\\b|\\bgiveaway\\b|\\bpromo codes?\\b",
    "\\b\\d+% off\\b|[$£€]\\d+ off\\b|\\b(?:best|early|top) deals?\\b|\\bon sale\\b|\\blowest price\\b|\\bgift guides?\\b|\\bwhere to buy\\b",
    "\\bas it happened\\b|\\bwatch live\\b|\\blive updates?\\b|\\blatest updates?\\b|^live\\b|\\bnews brief\\b|\\bcorrections? and clarifications?\\b|\\bletters?$",
    "\\|\\s*(?:[A-Z][\\w.’'-]+\\s*){1,4}$|\\beditorial\\b|\\bguardian view\\b",
    "\\bin pictures\\b|\\bphotographs?\\b|\\bphotos? of\\b|^apod\\b|^counting down to\\b|\\bcartoon\\b",
    "\\bawards?\\b.*\\bcontracts?\\b|\\bsupport services\\b|\\bstartup battlefield\\b|\\btechcrunch (?:disrupt|sessions)\\b|\\bour favou?rite (?:scoops|stories)\\b",
    "\\bpower rankings?\\b|\\btrade grades?\\b|\\bmock draft\\b|\\bfantasy (?:football|baseball|basketball|hockey)\\b|\\bbetting\\b|\\bodds\\b|\\bgossip\\b|\\brumou?rs?\\b|^sources?:",
  ].join("|"),
  "i",
);
const NOT_NEWS_PATH =
  /\/(?:commentisfree|audio|video|gallery|live|ng-interactive|crosswords|cartoon|podcasts?|picture|image-article|betting|fantasy)\//i;

/** World feeds carry everything, so a world story must also be about one of these. */
const WORLD_TOPICS = words(
  "discover\\w*|unearth\\w*|archaeolog\\w*|ancient|prehistoric|fossils?|dinosaurs?|mosaics?|museums?|heritage|unesco|monuments?|cathedral|manuscripts?",
  "record(?:s|-breaking)?|world[’']?s (?:first|largest|biggest|oldest|longest|tallest|fastest|smallest)|for the first time|milestones?|breakthroughs?|historic",
  "space|moon|lunar|mars|satellites?|telescopes?|astronom\\w*|astronauts?|eclipses?|comets?|meteors?|aurora\\w*|northern lights|volcan\\w*|erupt\\w*|glaciers?",
  "scien\\w*|species|wildlife|conservation\\w*|rewild\\w*|whales?|birds?|forests?|coral|oceans?|antarctic\\w*|arctic",
  "olympic\\w*|paralympic\\w*|world cup|championships?|tournaments?|marathon|festivals?|carnival|eurovision|nobel|new year[’']?s?|lunar new year|celebrat\\w*",
  "econom(?:y|ies|ic)|inflation|interest rates?|stock markets?|markets?|shares|ftse|nasdaq|currenc(?:y|ies)|bitcoin|mergers?|takeovers?|ipo|gold|oil prices?|retail\\w*|carmakers?|electric (?:cars?|vehicles?)",
  "technolog\\w*|ai|artificial intelligence|robots?|robotics|chips?|semiconductors?|renewables?|solar|nuclear fusion|high-speed rail|tourism|tourists?",
);

/** Why a story may not be posted, or null when it is fine. */
export function rejectStory(
  item: Pick<NewsItem, "title" | "summary" | "url" | "tags" | "category">,
): Rejection | null {
  const text = `${item.title}\n${item.summary}`;
  const all = `${text}\n${item.tags.join("\n")}`;
  if (POLITICS.test(all)) return "politics";
  if (CONFLICT.test(all)) return "conflict";
  if (TRAGEDY.test(all)) return "tragedy";
  if (CRIME.test(all)) return "crime";
  if (NOT_NEWS.test(item.title) || NOT_NEWS_PATH.test(new URL(item.url).pathname))
    return "not-news";
  if (item.category === "world" && !WORLD_TOPICS.test(text)) return "off-topic";
  // A shortened headline can say something else, so long ones are skipped instead.
  if (item.title.length > TITLE_MAX || item.title.length < 15) return "title-length";
  if (!inspectSpam(text).ok) return "spam";
  return null;
}

// ── Same story, different headline ────────────────────────────────────────────

const STOPWORDS = new Set(
  (
    "a an and are as at be but by can could does for from had has have he her his how if in into is it its just may " +
    "more most new no not now of off on one or our out over says say said she so than that the their them they this " +
    "to up was we were what when where which who why will with would you your after about amid before still first"
  ).split(" "),
);

export function headlineWords(title: string): Set<string> {
  const plain = title
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[’']s\b/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, (ch) => (/\p{M}|[’']/u.test(ch) ? "" : " "));
  return new Set(
    plain
      .split(/\s+/)
      .filter((word) => word.length > 1 && !STOPWORDS.has(word))
      .map((word) => (word.length > 3 ? word.replace(/(?:ies|es|s|ed|ing)$/, "") : word)),
  );
}

/** At least three meaningful words in common, making up most of the shorter headline. */
export function sameStory(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  let shared = 0;
  for (const word of a) if (b.has(word)) shared += 1;
  const shorter = Math.min(a.size, b.size);
  return (
    shorter > 0 && (shared === Math.max(a.size, b.size) || (shared >= 3 && shared / shorter >= 0.6))
  );
}
