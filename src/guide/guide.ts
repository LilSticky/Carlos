import { createHash } from "node:crypto";
import type { SheetKey } from "../config.js";
import { memberHelp, type HelpEntry } from "../discord/help.js";

/**
 * The guide forum: a start post, one post per channel Carlos posts in by himself (the announcement channel, the upload
 * channel) and one per public command. Carlos posts them in
 * GUIDE_FORUM_ID and edits them whenever this file, the /help texts or an example picture changes, so the forum stays
 * in step with what Carlos can do. Officer features (/lead) are not explained here.
 *
 * Keep it current: a new member command shows up by itself (its /help entry), a new screenshot kind of the web-app
 * (its uploads/prompts.ts) needs an entry in SCREENSHOT_KINDS, and the test fails for a command no post explains.
 */

type Sheets = Readonly<Partial<Record<SheetKey, string>>>;

export interface GuideContext {
  readonly sheets: Sheets;
  readonly uploadChannelId: string;
  /** The announcement channel: invitation cards and votes. */
  readonly announceChannelId: string;
}

/** One message of a post: Markdown text and, below it, the example pictures named like `guide/<image>.png`. */
export interface GuidePart {
  readonly text: string;
  readonly image?: string;
}

export interface GuidePost {
  /** Stays the same for the life of the post: Carlos finds its thread by it. */
  readonly key: string;
  readonly title: string;
  /** Forum tags, applied when the forum has a tag of that name. */
  readonly tags: readonly string[];
  readonly parts: readonly GuidePart[];
}

export const MAX_MESSAGE = 2000;
export const MAX_TITLE = 100;

const FOOTER = "-# Questions? Ask any R4.";

export interface ScreenshotKind {
  /** As the web-app calls the kind; also the name of its example pictures. */
  readonly key: string;
  /** The heading: the screen as the game names it. */
  readonly name: string;
  /** One line: where to find it and what to send. */
  readonly how: string;
}

export const SCREENSHOT_GROUPS: readonly { key: string; title: string; kinds: readonly ScreenshotKind[] }[] = [
  {
    key: "shots-own",
    title: "Your heroes, Raven and research",
    kinds: [
      {
        key: "bag",
        name: "Bag, tab Gear",
        how:
          "Open your **Bag**, tab **Gear**, and scroll from the top to the end, one picture per part, all in one post. This is " +
          "the quickest way to show the gear of all your heroes, and it shows your Raven gear too.",
      },
      {
        key: "hero",
        name: "Hero page",
        how: "Open a hero. Send the tabs **Stats**, **Stars** and **Skill** in one post. They show the gear and tell **/player** which skill to level next.",
      },
      {
        key: "raven",
        name: "Raven",
        how: "The Raven window. Send the tabs **Stats**, **Raven Gear**, **Raven Evolve** and **Epigraph Plan** in one post. They fill the Raven page of **/player**.",
      },
      {
        key: "research",
        name: "Research Lab",
        how:
          "The Research Lab screen with every research tree and its percentage. Then open a tree and scroll from its " +
          "top to the end, one picture per part. The combat trees fill the Tech page of **/player**.",
      },
      { key: "curio", name: "Curio Hall", how: "The tab **Overview** with your Total Curio Might, then the tab **Gallery**: scroll and send each part." },
      { key: "honor", name: "Hall of Honor", how: "One picture for each tab: **Warrior Mentor**, **Warlock Mentor** and **Ranger Mentor**. Scroll if a tab has more heroes." },
    ],
  },
  {
    key: "shots-scout",
    title: "Scout reports",
    kinds: [
      {
        key: "scout",
        name: "Scout report",
        how: "Open the report in your Mail. It shows the scouted player, their place on the map and their resources: the farm search on the website lives from it.",
      },
    ],
  },
];

/** Every kind the guide explains. */
export const SCREENSHOT_KINDS: readonly ScreenshotKind[] = SCREENSHOT_GROUPS.flatMap((g) => g.kinds);

/** Sections packed into as few messages as fit, in order; a section is never split. */
export function pack(sections: readonly string[], limit = MAX_MESSAGE): string[] {
  const out: string[] = [];
  for (const s of sections) {
    const last = out.length - 1;
    if (last >= 0 && out[last]!.length + 2 + s.length <= limit) out[last] += `\n\n${s}`;
    else out.push(s);
  }
  return out;
}

/** What a command post adds to the command's /help text: where it ties in with a channel. */
const COMMAND_NOTES: Readonly<Record<string, (ctx: GuideContext) => string>> = {
  iam: (ctx) => `Do this first: without it Carlos cannot tell whose screenshots arrive in <#${ctx.uploadChannelId}>.`,
  whisper: (ctx) => `Which screens Carlos can read: see the post about <#${ctx.uploadChannelId}>.`,
  rotation: (ctx) => `Each day Carlos also posts the caravan message in <#${ctx.announceChannelId}> and tags the driver.`,
};

/** One post per public command: what it does, examples, and how it ties in with a channel. */
function commandPost(e: HelpEntry, ctx: GuideContext): GuidePost {
  // "This list" says nothing outside /help itself
  const title = e.name === "help" ? "/help: every command and how it works" : `/${e.name}: ${e.summary}`;
  const examples = e.examples.map(([typed, does]) => `- \`${typed}\`: ${does}`).join("\n");
  const note = COMMAND_NOTES[e.name]?.(ctx);
  return {
    key: `cmd-${e.name}`,
    title: title.length <= MAX_TITLE ? title : `/${e.name}`,
    tags: ["Commands"],
    parts: [{ text: `# **/${e.name}**\n${e.details}\n\n${examples}${note ? `\n\n${note}` : ""}\n\n${FOOTER}` }],
  };
}

/** The posts for this server: only what Carlos offers here (sheets with a link). */
export function guidePosts(ctx: GuideContext): GuidePost[] {
  const upload = `<#${ctx.uploadChannelId}>`;
  const announce = `<#${ctx.announceChannelId}>`;
  const channels: GuidePost[] = [];

  // the announcement channel: everything Carlos posts there by himself
  const announced: string[] = [];
  if (ctx.sheets.coachman) {
    announced.push("## Coachman Express\nEvery day a caravan card, three hours before set-up: who drives, set-up and boarding in your own time with a countdown. The driver of the day is tagged.");
  }
  if (ctx.sheets.kvk) {
    announced.push(
      "## KvK vote\nBefore each Royal City battle on Day VI: press **Participate** or **Stay out**, or **Don't know yet** if you can't tell " +
        "yet. You can change it until Day VI " +
        "starts; please vote in game too, it shows your Might. Then Carlos posts who comes and how strong we are.",
    );
  }
  if (ctx.sheets.siege) {
    announced.push(
      "## Undead Siege\nShortly before each siege Carlos posts the link to the help list on the website. It shows who near you needs a " +
        "squad: copy the coordinates, send one and tap **Sent**, so everyone sees who is still open. Nobody has to sign up before.",
    );
  }
  if (announced.length) {
    channels.push({
      key: "announce",
      title: "Event announcements: what Carlos posts there",
      tags: ["Channels"],
      parts: pack([`# ${announce}\nCarlos posts here by himself. Keep an eye on it.`, ...announced, FOOTER]).map((text) => ({ text })),
    });
  }

  // the upload channel: how to send, then every screen Carlos reads, with examples
  channels.push({
    key: "send",
    title: "Report inbox: send your screenshots",
    tags: ["Channels", "Screenshots"],
    parts: [
      {
        text:
          `# ${upload}\n` +
          "- Post up to **10 screenshots at once**. No text needed, no cropping.\n" +
          "- Only the screens below are read. Everything else, such as battle reports and rankings, is no longer needed: " +
          "Might, kills and members come from the Last Asylum Tracker by themselves.\n" +
          "- Many uploads at once? Carlos keeps yours and sends them by themselves when it is their turn: the post " +
          "shows an hourglass until then, and you need not post it again.\n" +
          "- Something went wrong? Press **Retry** under Carlos's answer.\n" +
          "- Private? Use **/whisper** instead.\n" +
          "- No Discord at hand? Upload them on the alliance website (**My uploads**); Carlos posts them here for " +
          "you, unless you tick **Whisper**.\n\n" +
          "Which screens, with an example of each:",
      },
      ...SCREENSHOT_GROUPS.flatMap((g): GuidePart[] => [
        { text: `## ${g.title}` },
        ...g.kinds.map((k): GuidePart => ({ text: `### ${k.name}\n${k.how}`, image: k.key })),
      ]),
      { text: FOOTER },
    ],
  });

  const commands = memberHelp(ctx.sheets).map((e) => commandPost(e, ctx));
  const list = (posts: readonly GuidePost[]) => posts.map((p) => `- ${p.title}`).join("\n");
  const start: GuidePost = {
    key: "start",
    title: "Start here: what Carlos does for you",
    tags: ["Start here"],
    parts: pack([
      "# Start here\n" +
        "Carlos is our alliance bot.\n" +
        "1. Run **/iam** once with your in-game name, or press **I'm in the alliance** under your welcome post. New here? An R4 confirms your name, then you get your Discord role.\n" +
        `2. Post game screenshots in ${upload}. That post shows which screens help.\n` +
        `3. Keep an eye on ${announce}: Carlos posts his cards there.\n` +
        "4. Type **/help** for all commands.",
      `**Channels:**\n${list(channels)}`,
      `**Commands:**\n${list(commands)}`,
      FOOTER,
    ]).map((text) => ({ text })),
  };
  return [start, ...channels, ...commands];
}

/** The fingerprint of a post and its pictures: a change of either makes Carlos edit the post. */
export function fingerprint(post: GuidePost, pictures: (image: string) => readonly { name: string; bytes: Uint8Array }[]): string {
  const h = createHash("sha256").update(JSON.stringify(post));
  for (const p of post.parts) {
    for (const pic of p.image ? pictures(p.image) : []) h.update(pic.name).update(pic.bytes);
  }
  return h.digest("hex");
}
