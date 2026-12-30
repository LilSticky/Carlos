import { z } from "zod";

/** A setting is missing or wrong. Lists the setting names only, never their values. */
export class ConfigError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`Carlos cannot start:\n- ${problems.join("\n- ")}`);
    this.name = "ConfigError";
  }
}

export interface Config {
  readonly discordToken: string;
  readonly appId: string;
  readonly guildId: string;
  /** Whether Carlos keeps the roles R4, Member and Guest: off, preview (he only logs what he would change) or on. */
  readonly roleSync: "off" | "preview" | "on";
  /** Role IDs, for a server where the roles are not called R4, Member, Guest and R5. */
  readonly roleIds: Readonly<Partial<Record<"r4" | "member" | "guest" | "r5", string>>>;
  /** Where Carlos welcomes newcomers; without it, where Discord announces them. */
  readonly welcomeChannelId?: string;
  /** Where R4 and R5 confirm the names newcomers picked: a channel only officers read; by default the logs channel. */
  readonly linkRequestChannelId: string;
  readonly uploadChannelId: string;
  readonly sheetSecret: string;
  readonly dataDir: string;
  /** The /exec links of the sheets whose Bot.js Carlos may ask; a sheet without a link has no commands. */
  readonly sheets: Readonly<Partial<Record<SheetKey, string>> & { members: string }>;
  /**
   * The announcement channel: invitation cards (KvK vote), the Undead Siege help list, event announcements from /lead post and
   * the follow-ups (KvK Readiness card). Invitations and announcements tag @here there.
   */
  readonly announceChannelId: string;
  /** The logs channel: every log line and every command, button and upload, for the officers to follow. */
  readonly logChannelId: string;
  /** The forum channel where Carlos keeps the guide posts up to date; without it there is no guide. */
  readonly guideForumId?: string;
}

export type SheetKey = "coachman" | "events" | "kvk" | "stats" | "members" | "siege" | "duel" | "elixir";

/** The setting that holds each sheet's /exec link. */
export const SHEET_SETTINGS = {
  coachman: "COACHMAN_URL",
  events: "EVENTS_URL",
  kvk: "KVK_URL",
  stats: "STATS_URL",
  members: "MEMBERS_URL",
  siege: "SIEGE_URL",
  duel: "DUEL_URL",
  elixir: "ELIXIR_URL",
} as const satisfies Record<SheetKey, string>;

// the sheet's /exec link, or since the switch-over the web-app's door for that area (https://<host>/door/<area>)
const execLink = z
  .string()
  .trim()
  .regex(
    /^https:\/\/(script\.google\.com\/\S+\/exec|[a-z0-9.-]+(:\d+)?\/door\/[a-z]+)$/i,
    "must be the /exec link of the sheet's web app or the web-app's https://<host>/door/<area> address",
  );

const snowflake = z.string().trim().regex(/^\d{17,20}$/, "must be a Discord ID (17 to 20 digits)");

const schema = z.object({
  DISCORD_TOKEN: z.string().trim().min(1, "is missing"),
  DISCORD_APP_ID: snowflake,
  GUILD_ID: snowflake,
  UPLOAD_CHANNEL_ID: snowflake,
  SHEET_SECRET: z.string().trim().min(24, "must be the BOT_SECRET of the sheets' web apps (24 characters or more)"),
  DATA_DIR: z.string().trim().min(1).default("data"),
  COACHMAN_URL: execLink.optional(),
  EVENTS_URL: execLink.optional(),
  KVK_URL: execLink.optional(),
  STATS_URL: execLink.optional(),
  MEMBERS_URL: execLink,
  SIEGE_URL: execLink.optional(),
  // Alliance Duel has no sheet of its own: only the web-app's door; by default next to the members door
  DUEL_URL: execLink.optional(),
  // Elixir Scramble sign-up card: only the web-app's door; by default next to the members door
  ELIXIR_URL: execLink.optional(),
  // the alliance's announcement channel; SIEGE_CHANNEL_ID (the old siege channel) is no longer read
  ANNOUNCE_CHANNEL_ID: snowflake.default("1575230778902716446"),
  LOG_CHANNEL_ID: snowflake.default("1577065040572579870"),
  GUIDE_FORUM_ID: snowflake.optional(),
  ROLE_SYNC: z.string().trim().toLowerCase().pipe(z.enum(["off", "preview", "on"], "must be off, preview or on")).default("preview"),
  ROLE_R4_ID: snowflake.optional(),
  ROLE_MEMBER_ID: snowflake.optional(),
  ROLE_GUEST_ID: snowflake.optional(),
  ROLE_R5_ID: snowflake.optional(),
  WELCOME_CHANNEL_ID: snowflake.optional(),
  LINK_REQUEST_CHANNEL_ID: snowflake.optional(),
});

export function readConfig(env: Readonly<Record<string, string | undefined>>): Config {
  const blankless = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v.trim() !== ""));
  const parsed = schema.safeParse(blankless);
  if (!parsed.success) {
    throw new ConfigError(
      parsed.error.issues.map((issue) => {
        const name = String(issue.path[0] ?? "?");
        return issue.code === "invalid_type" ? `${name} is missing` : `${name} ${issue.message}`;
      }),
    );
  }
  const e = parsed.data;
  const sheets: Partial<Record<SheetKey, string>> = {};
  for (const key of Object.keys(SHEET_SETTINGS) as SheetKey[]) {
    const url = e[SHEET_SETTINGS[key]];
    if (url) sheets[key] = url;
  }
  // the web-app's Alliance Duel door sits next to its members door; the sheets never had one
  if (!sheets.duel && /\/door\/members$/i.test(e.MEMBERS_URL)) sheets.duel = e.MEMBERS_URL.replace(/\/door\/members$/i, "/door/duel");
  if (!sheets.elixir && /\/door\/members$/i.test(e.MEMBERS_URL)) sheets.elixir = e.MEMBERS_URL.replace(/\/door\/members$/i, "/door/elixir");
  return {
    discordToken: e.DISCORD_TOKEN,
    appId: e.DISCORD_APP_ID,
    guildId: e.GUILD_ID,
    uploadChannelId: e.UPLOAD_CHANNEL_ID,
    sheetSecret: e.SHEET_SECRET,
    dataDir: e.DATA_DIR,
    sheets: { ...sheets, members: e.MEMBERS_URL },
    announceChannelId: e.ANNOUNCE_CHANNEL_ID,
    logChannelId: e.LOG_CHANNEL_ID,
    roleSync: e.ROLE_SYNC,
    linkRequestChannelId: e.LINK_REQUEST_CHANNEL_ID ?? e.LOG_CHANNEL_ID,
    roleIds: {
      ...(e.ROLE_R4_ID ? { r4: e.ROLE_R4_ID } : {}),
      ...(e.ROLE_MEMBER_ID ? { member: e.ROLE_MEMBER_ID } : {}),
      ...(e.ROLE_GUEST_ID ? { guest: e.ROLE_GUEST_ID } : {}),
      ...(e.ROLE_R5_ID ? { r5: e.ROLE_R5_ID } : {}),
    },
    ...(e.WELCOME_CHANNEL_ID ? { welcomeChannelId: e.WELCOME_CHANNEL_ID } : {}),
    ...(e.GUIDE_FORUM_ID ? { guideForumId: e.GUIDE_FORUM_ID } : {}),
  };
}
