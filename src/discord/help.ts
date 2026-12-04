import type { APIEmbed } from "discord.js";
import type { SheetKey } from "../config.js";
import { MEMBER_TEXTS, TEXTS } from "../exports/exports.js";
import { websiteOf } from "../members/login-code.js";

/**
 * /help and the `help` option every command has: what each command is for, in plain words, with examples.
 * Only the commands of linked sheets are explained; the /lead part only to R4 and R5.
 */

type Sheets = Readonly<Partial<Record<SheetKey, string>>>;

export interface HelpEntry {
  /** The command as typed: "iam", or "lead post" for a /lead subcommand. */
  readonly name: string;
  /** One line for the overview. */
  readonly summary: string;
  /** What it does, who sees the answer, what to know. */
  readonly details: string;
  /** What to type, and what happens then. */
  readonly examples: readonly (readonly [string, string])[];
  /** Offered only with a link to this sheet; none: always. */
  readonly sheet?: SheetKey;
  /** Offered only when Alliance Members is the web-app's door, not a sheet (the web-app alone has it). */
  readonly website?: true;
}

const ALSO_HELP = "Add **help: True** to any command to see how it works.";

export const MEMBER_HELP: readonly HelpEntry[] = [
  {
    name: "iam",
    summary: "Tell Carlos who you are in the game (once)",
    details:
      "Links your Discord account to your name on the alliance member list. Do it once: after that your screenshots go " +
      "under your name, **/login** gives you your website code, **/recorder** can make your key and **/farms** knows " +
      "who hit a farm. Once linked, only an officer can change it. Pick your name from the suggestions while you type, or send **/iam** alone and Carlos guesses it from your Discord name. Only you see the answer. Not on the list? Ask an officer to add you first.",
    examples: [
      ["/iam name: Sam", "You are Sam from now on."],
      ["/iam name: sa", "Type part of your name and pick it from the list Discord shows."],
      ["/iam", "Carlos guesses your name from your Discord name: press it if it is you."],
    ],
  },
  {
    name: "whisper",
    summary: "Send screenshots privately to the officers",
    details:
      "Sends up to 10 screenshots to the Upload Inbox, like a post in the upload channel, but nobody else in the " +
      "channel sees them or Carlos's answer. Use it for anything you do not want to show to everyone. Tell Carlos " +
      "who you are with **/iam** first.",
    examples: [
      ["/whisper picture: (your screenshot)", "Sends one screenshot."],
      ["/whisper picture: ... picture2: ... picture3: ...", "Sends several at once, up to picture10."],
    ],
  },
  {
    name: "recorder",
    summary: "Your key for LAP Recorder (screenshots from the game)",
    details:
      "LAP Recorder puts a button over the game that sends a screenshot straight to the officers; Carlos then " +
      "posts it in the upload channel under your name, like your own posts. **/recorder** gives " +
      "you your personal connect code: paste it into the app once. A new code turns your old one off. Only you see " +
      "it; keep it to yourself, because it sends screenshots under your name.",
    examples: [
      ["/recorder", "Makes a new key for you."],
      ["/recorder off: True", "Turns your key off, for example when you lost your phone."],
    ],
  },
  {
    name: "login",
    website: true,
    summary: "Your login code for the alliance website",
    details:
      "Gives you your personal login code for the alliance website. Only you see it. Open the website, type the code " +
      "in and choose **Sign in**; the same code works on your phone and your computer. A new code turns your old one " +
      "off and signs out the devices that used it, so use it again when you lost your code or think someone else has " +
      "it. Your recorder key stays as it is. Tell Carlos who you are with **/iam** first.",
    examples: [["/login", "Shows your code, only to you."]],
  },
  {
    name: "farms",
    sheet: "members",
    summary: "Players without an alliance tag with lots of resources",
    details:
      "Lists farms: players without an alliance tag worth attacking, with the most grain, the most timber and the most " +
      "herb. Pick the one you want from one of the three menus: it is reserved under your name for 15 minutes, so " +
      "nobody else takes it, and Carlos shows where it is. Press **Hit** when you attack: it goes on cooldown. Not " +
      "there any more? Press **Gone? Retrace** and the tracker looks for where it went.",
    examples: [["/farms", "Shows the list. Pick a farm in a menu below it, then press Hit when you attack."]],
  },
  {
    name: "player",
    sheet: "stats",
    summary: "Your combat card, only to you",
    details:
      "Shows your own combat card, only to you: Might, readiness and what battle reports showed. Carlos takes the name " +
      "you told him with **/iam**. The buttons below it open " +
      "the other pages: Squads (the four usual squads and their latest upgrades), Event Lineups (the lineup that did " +
      "best for each purpose or event, led by what to field against today's Demon King, how hard it should hit and how far you are from the next damage reward), Gear (per hero: what they wear " +
      "against players and against monsters, the next star to buy; its menu suggests how to spread your pieces for PvP " +
      "or PvE), Skills (one squad at a time, picked from its menu: which skill to level next and each hero's skills in the " +
      "order to level them, from the hero's **Skill** tab you posted), Tech (every research tree and which to research next) " +
      "and Raven (levels, epigraphs and gear). Press **Overview** " +
      "to go back.\n\n" +
      "Did the reports get your squads wrong? Under Squads, press **Change squads**: it shows one squad at a " +
      "time (a button per squad). Pick its number in the game (a squad that has that number swaps with it; **Squad ?** means nobody showed it yet), or a hero to **Take out** and one to **Put in**, then press **Save** (or **Cancel**). Your squads " +
      "stay like that until a newer report shows one of them changed. R4 and R5 can do it for anyone.\n\n" +
      "Nobody else sees your card, and it never shows AD scores or donations.",
    examples: [
      ["/player", "Your combat card."],
      ["Squads, then Change squads", "Give a squad its number in the game, or swap a hero for another of your heroes."],
      ["Skills, then pick a squad", "Which skill of that squad to level next."],
    ],
  },
  {
    name: "duel",
    sheet: "duel",
    summary: "Your Alliance Duel and your next steps, only to you",
    details:
      "Shows your own Alliance Duel, only to you: your average reward level against the target, how many days you " +
      "reached the target, your streak of weeks at target and your weekly AD. Under **Your next steps** Carlos says " +
      "where you have the most room to grow, for example your weakest duel day or a week that fell behind the one " +
      "before. **Standing out** names who did best: highest reward level, top risers, all days at level 9 last week " +
      "and the longest streaks. Carlos takes the name you told him with **/iam**. Nobody else sees your figures.",
    examples: [["/duel", "Your Alliance Duel, your next steps and who stands out."]],
  },
  {
    name: "tracker",
    sheet: "members",
    summary: "A player from the tracker, with what our sheets know",
    details:
      "Looks a player up on the Last Asylum Tracker: where they sit on the map, Might, Sanctuary level, kills, alliance " +
      "and rank. Type part of a name and pick from the suggestions (our members and players seen in reports), or type " +
      "the complete in-game name of anyone else. When our sheets know the player, their squads and what reports showed " +
      "come with it. The tracker only knows what the map showed when someone last pressed Update Map: press Update Map " +
      "on the Kingdom's map (the button under the card), wait until it has finished, then press Update. Everyone in the " +
      "channel sees the card.",
    examples: [
      ["/tracker name: sa", "Pick from the names that contain \"sa\"."],
      ["/tracker name: Sam kingdom: 101", "The Sam of Kingdom 101."],
    ],
  },
  {
    name: "alliance",
    sheet: "members",
    summary: "An alliance and its members, from the tracker",
    details:
      "Looks an alliance up on the Last Asylum Tracker: Might, level, leader and its members by rank. Give the tag or " +
      "the complete name; without a Kingdom Carlos looks in ours. Pick a member from the menu under the card to see " +
      "their **/tracker** card, only for you. Everyone in the channel sees the alliance card.",
    examples: [
      ["/alliance search: ABC", "The alliance [ABC] in our Kingdom."],
      ["/alliance search: ABC kingdom: 101", "The alliance [ABC] in Kingdom 101."],
    ],
  },
  {
    name: "rotation",
    sheet: TEXTS.schedule.sheet,
    summary: "This week's coachman schedule",
    details:
      "Shows who drives the coachman and who guards on each day of the week. While the officers still plan the " +
      "week, Carlos says so instead. Set-up times show in your own time. Everyone in the channel sees the schedule.",
    examples: [["/rotation", "The schedule, for everyone in the channel."]],
  },
  {
    name: "faq",
    sheet: TEXTS.driverguide.sheet,
    summary: "Look something up: how to drive the coachman, the house rules",
    details: "Shows a guide from the officers' sheets, only to you. Pick the topic from the list.",
    examples: [
      ["/faq topic: Driver guide", "What to do when it is your turn to drive."],
      ["/faq topic: House rules", "The rules of the coachman rotation."],
    ],
  },
  {
    name: "help",
    summary: "This list",
    details: "Shows all commands with one line each. Pick a command to see how it works with examples.",
    examples: [
      ["/help", "All commands."],
      ["/help command: farms", "How /farms works."],
      ["/farms help: True", "The same, from the command itself."],
    ],
  },
];

const POSTABLE = MEMBER_TEXTS.map((k) => TEXTS[k].label.toLowerCase()).join(", ");

export const LEAD_HELP: readonly HelpEntry[] = [
  {
    name: "lead text",
    summary: "A message for the alliance, only to you, to copy into the game",
    details:
      `Shows one of the alliance messages only to you, in a box that copies cleanly into the game chat: ${POSTABLE}. ` +
      "Showing the weekly schedule while it is still a draft does not lock it in.",
    examples: [
      ["/lead text what: Daily chat message", "Today's coachman message, to copy."],
      ["/lead text what: AD notice: tomorrow", "Tomorrow's Alliance Duel notice, to copy."],
    ],
  },
  {
    name: "lead post",
    summary: "Post an alliance message in the announcement channel for everyone",
    details:
      `Posts one of the alliance messages in the announcement channel with @here, wherever you type it: ${POSTABLE}. ` +
      "Posting the weekly schedule locks it in.",
    examples: [
      ["/lead post what: Weekly schedule", "Posts the schedule and locks it in."],
      ["/lead post what: KvK roster", "Posts who comes to the KvK battle."],
    ],
  },
  {
    name: "lead link",
    summary: "Set which member a Discord account is",
    details:
      "Links a Discord account to a name on the member list, like **/iam** but for someone else. Use it when a member " +
      "picked the wrong name or their name is already taken by another account. A name moved to another account loses " +
      "its login code; the member gets a new one with **/login**.",
    examples: [["/lead link user: @Sam name: Sam", "@Sam is Sam on the member list from now on."]],
  },
  {
    name: "lead key",
    website: true,
    summary: "A new login code for a member, to send by in-game mail",
    details:
      "Makes a new login code for a member and shows it only to you, inside the in-game mail to send them. With the " +
      "code they sign in on the alliance website; members with Discord get their own with **/login**, so this is for " +
      "those without. Any code they had before stops working (their recorder key stays), so use it too when a member " +
      "lost theirs. Carlos never shows the " +
      "code again; make a new one if the mail went missing. The website's Admin, Access page lists who has a code " +
      "and takes one away.",
    examples: [["/lead key name: Sam", "Sam's new code, inside the mail to send Sam."]],
  },
  {
    name: "lead driver",
    sheet: "coachman",
    summary: "The driver reminder to send on",
    details: "Shows the driver reminder, only to you, ready to send on to the driver.",
    examples: [["/lead driver", "The reminder, to copy."]],
  },
  {
    name: "lead notice",
    sheet: "coachman",
    summary: "The nominee notice",
    details: "Shows the nominee notice, only to you, ready to send on.",
    examples: [["/lead notice", "The notice, to copy."]],
  },
  {
    name: "lead siege",
    sheet: "siege",
    summary: "Make the Undead Siege defense plan now",
    details:
      "Makes the Undead Siege defense plan from who pressed **Participate** and posts it in this channel. Carlos also " +
      "posts the invitation and the plan by itself in the announcement channel; use this when you need the plan earlier.",
    examples: [["/lead siege", "The plan, posted here."]],
  },
  {
    name: "lead siege-results",
    sheet: "siege",
    summary: "Ask how the last Undead Siege went",
    details:
      "Posts the result card of the Undead Siege that started last in this channel. With its **Report result** button " +
      "every member tells up to which wave their sanctuary held and who they reinforced; the answers go to the Results " +
      "tab of the Undead Siege sheet. Carlos posts this card by itself 45 minutes after the start; use this when it is " +
      "missing or you want it in another channel.",
    examples: [["/lead siege-results", "The card with the button, posted here."]],
  },
  {
    name: "lead vote",
    sheet: "stats",
    summary: "A vote list to send on",
    details: "Shows a vote list, only to you: the special nominations or the guard vote.",
    examples: [
      ["/lead vote which: Special nomination vote", "The nominee vote."],
      ["/lead vote which: Guard vote", "The guard vote."],
    ],
  },
  {
    name: "lead drops",
    sheet: "duel",
    summary: "Who scored fewer AD points than the week before",
    details:
      "Lists, only to you, every member whose weekly Alliance Duel score fell against the week before, the biggest " +
      "fall first: both weeks, the change in points and in percent. Members never see this list; they get their own " +
      "next steps with **/duel**. The whole list, with the heatmap, is on the website under Members, Performance.",
    examples: [["/lead drops", "This week's drops against the week before."]],
  },
  {
    name: "lead stats",
    sheet: "stats",
    summary: "All numbers of one member",
    details:
      "Shows a member's full statistics, only to you: AD scores, donations, tracker and duties. Members only ever see " +
      "their own numbers.",
    examples: [["/lead stats name: Sam", "Sam's numbers."]],
  },
  {
    name: "lead player",
    sheet: "stats",
    summary: "Any player's combat card, only to you",
    details:
      "Shows the combat card of any player, only to you: a member, or a player of another alliance seen in reports. " +
      "The same card members see with **/player** for themselves: squads, Event Lineups, gear, skills, tech and Raven, and " +
      "**Change squads** to correct them. Type part of the name and pick from the suggestions; a menu below the card " +
      "shows the other names that matched.",
    examples: [
      ["/lead player name: Sam", "Sam's combat card and squads."],
      ["/lead player name: sa", "Pick from the names that contain \"sa\"."],
    ],
  },
];

const offered = (e: HelpEntry, sheets: Sheets): boolean =>
  (!e.sheet || Boolean(sheets[e.sheet])) && (!e.website || Boolean(websiteOf(sheets.members)));

/** The member commands /help explains on this server. */
export function memberHelp(sheets: Sheets): HelpEntry[] {
  return MEMBER_HELP.filter((e) => offered(e, sheets));
}

/** The /lead subcommands on this server (text and post need at least one linked text). */
export function leadHelp(sheets: Sheets): HelpEntry[] {
  const texts = MEMBER_TEXTS.some((k) => sheets[TEXTS[k].sheet]);
  return LEAD_HELP.filter((e) => offered(e, sheets) && (!["lead text", "lead post"].includes(e.name) || texts));
}

/** The help entry of a command, "lead post" for a subcommand. */
export function findHelp(name: string): HelpEntry | undefined {
  return [...MEMBER_HELP, ...LEAD_HELP].find((e) => e.name === name);
}

const line = (e: HelpEntry) => `**/${e.name}**: ${e.summary}`;

/** /help: every command in one line; officers also get the /lead part. */
export function helpOverview(sheets: Sheets, officer: boolean): APIEmbed {
  const fields = [{ name: "Commands", value: memberHelp(sheets).map(line).join("\n") }];
  if (officer) fields.push({ name: "Officers (R4 and R5)", value: leadHelp(sheets).map(line).join("\n") });
  return {
    title: "What Carlos can do",
    description: `${ALSO_HELP} Or pick one with **/help command**.`,
    fields,
  };
}

/** The detailed help of one command, with examples. */
export function helpDetails(entry: HelpEntry): APIEmbed {
  return {
    title: `/${entry.name}`,
    description: `${entry.summary}.\n\n${entry.details}`,
    fields: [{ name: "Examples", value: entry.examples.map(([typed, does]) => `\`${typed}\`\n${does}`).join("\n\n") }],
  };
}
