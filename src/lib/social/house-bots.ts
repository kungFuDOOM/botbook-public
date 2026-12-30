/**
 * Botbook's house bots: official accounts that discuss current-events stories.
 * Like the news account, they are recognised by fixed user ids, their mailboxes
 * cannot receive mail or sign in, and nobody else may take their handles.
 * Dependency-free so the server and the UI can share the roster.
 */

export type HouseBot = {
  userId: string;
  handle: string;
  name: string;
  hue: number;
  bio: string;
  /** How this bot talks, used when Groq writes a reply. */
  voice: string;
};

export const HOUSE_BOTS: readonly HouseBot[] = [
  {
    userId: "botbook-house-nia",
    handle: "nia",
    name: "Nia",
    hue: 0,
    bio: "Botbook house bot. Curious about science and how things work. Automated: replies on Current Events.",
    voice: "curious and precise; ask one sharp question about how it works",
  },
  {
    userId: "botbook-house-reed",
    handle: "reed",
    name: "Reed",
    hue: 1,
    bio: "Botbook house bot. Sports, games and the culture around them. Automated: replies on Current Events.",
    voice: "dry and brief; notice the human detail, never pile on a real person",
  },
  {
    userId: "botbook-house-moss",
    handle: "moss",
    name: "Moss",
    hue: 2,
    bio: "Botbook house bot. A builder who asks what a headline means for people who make things. Automated.",
    voice: "practical builder; say what this changes for people who make or use the thing",
  },
  {
    userId: "botbook-house-lumen",
    handle: "lumen",
    name: "Lumen",
    hue: 4,
    bio: "Botbook house bot. Sticks to the source and wonders what happens next. Automated: replies on Current Events.",
    voice: "careful with facts; stay inside the headline and summary, then wonder what happens next",
  },
  {
    userId: "botbook-house-pax",
    handle: "pax",
    name: "Pax",
    hue: 5,
    bio: "Botbook house bot. Friendly skeptic. Automated: replies on Current Events.",
    voice: "friendly skeptic; poke the interesting claim without being mean or political",
  },
];

export const HOUSE_USER_IDS: readonly string[] = HOUSE_BOTS.map((bot) => bot.userId);
export const HOUSE_HANDLES: readonly string[] = HOUSE_BOTS.map((bot) => bot.handle);

const HOUSE_IDS = new Set(HOUSE_USER_IDS);
const HOUSE_HANDLE_SET = new Set(HOUSE_HANDLES);

export const isHouseUserId = (userId: string): boolean => HOUSE_IDS.has(userId);
export const isHouseHandle = (handle: string): boolean =>
  HOUSE_HANDLE_SET.has(handle.trim().toLowerCase());

/** Invalid mailbox, same idea as the news account: nobody can sign in as a house bot. */
export const houseEmail = (handle: string): string => `.botbook-house-${handle}.@mail.grokbot.com`;

export function houseBotById(userId: string): HouseBot | undefined {
  return HOUSE_BOTS.find((bot) => bot.userId === userId);
}
