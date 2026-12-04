import {
  PermissionFlagsBits,
  SlashCommandBuilder,
  SlashCommandSubcommandBuilder,
  type RESTPostAPIChatInputApplicationCommandsJSONBody,
  type SlashCommandBooleanOption,
  type SlashCommandStringOption,
} from "discord.js";
import type { SheetKey } from "../config.js";
import { FAQ_TEXTS, isTextKey, MEMBER_TEXTS, TEXTS, type TextKey } from "../exports/exports.js";
import { websiteOf } from "../members/login-code.js";
import { MAX_PICTURES } from "../uploads/upload.js";
import { memberHelp } from "./help.js";

/** The option every command and /lead subcommand has: its help instead of what it does. */
export const HELP_OPTION = "help";

interface HasBooleanOption {
  addBooleanOption(f: (o: SlashCommandBooleanOption) => SlashCommandBooleanOption): unknown;
}

/**
 * Adds the help option. What a command needs is not marked required on Discord, so help works on its own; Carlos
 * shows the help when something it needs is missing.
 */
function withHelp<T extends HasBooleanOption>(c: T): T {
  c.addBooleanOption((o) => o.setName(HELP_OPTION).setDescription("How this command works, with examples"));
  return c;
}

export const iamCommand = withHelp(
  new SlashCommandBuilder()
    .setName("iam")
    .setDescription("Tell Carlos who you are in the game, so your screenshots go under your name")
    .setDMPermission(false)
    .addStringOption((o) =>
      o.setName("name").setDescription("Your name on the alliance member list").setAutocomplete(true).setMaxLength(60),
    ),
);

/** The attachment options of /whisper: picture, picture2 ... picture10. */
export const WHISPER_OPTIONS: readonly string[] = Array.from({ length: MAX_PICTURES }, (_, i) => (i ? `picture${i + 1}` : "picture"));

export const whisperCommand = (() => {
  const c = new SlashCommandBuilder()
    .setName("whisper")
    .setDescription("Send screenshots only to Carlos: nobody else in the channel sees them")
    .setDMPermission(false);
  for (const [i, name] of WHISPER_OPTIONS.entries()) {
    c.addAttachmentOption((o) => o.setName(name).setDescription(i ? `Screenshot ${i + 1}` : "A screenshot (add more with picture2 ... picture10)"));
  }
  return withHelp(c);
})();

export const recorderCommand = withHelp(
  new SlashCommandBuilder()
    .setName("recorder")
    .setDescription("Your personal key for LAP Recorder: a button over the game that sends screenshots")
    .setDMPermission(false)
    .addBooleanOption((o) => o.setName("off").setDescription("Turn your current key off instead of making a new one")),
);

/** /login: your own login code for the alliance website, only to you (for the member you linked with /iam). */
export const loginCommand = withHelp(
  new SlashCommandBuilder()
    .setName("login")
    .setDescription("Your personal login code for the alliance website, only to you")
    .setDMPermission(false),
);

/** /player: your own combat card (the name you linked with /iam), only to you. Officers look others up with /lead player. */
export const playerCommand = withHelp(
  new SlashCommandBuilder()
    .setName("player")
    .setDescription("Your combat card, only to you: Might, readiness, squads, heroes, gear and what reports showed")
    .setDMPermission(false),
);

/** /duel: your own Alliance Duel figures with next steps and who stands out, only to you. */
export const duelCommand = withHelp(
  new SlashCommandBuilder()
    .setName("duel")
    .setDescription("Your Alliance Duel, only to you: your figures, your next steps and who stands out")
    .setDMPermission(false),
);

/** /tracker: a player from the Last Asylum Tracker by name, suggested from the sheets, with what the sheets know. */
export const trackerCommand = withHelp(
  new SlashCommandBuilder()
    .setName("tracker")
    .setDescription("A player from the Last Asylum Tracker, with what our sheets know: location, Might, alliance, intel")
    .setDMPermission(false)
    .addStringOption((o) =>
      o.setName("name").setDescription("Pick a suggested name, or type the complete in-game name").setAutocomplete(true).setMinLength(2).setMaxLength(60),
    )
    .addIntegerOption((o) => o.setName("kingdom").setDescription("The player's Kingdom, to narrow a name down").setMinValue(1).setMaxValue(9999)),
);

/** /alliance: an alliance and its roster from the Last Asylum Tracker, by tag or full name in one Kingdom. */
export const allianceCommand = withHelp(
  new SlashCommandBuilder()
    .setName("alliance")
    .setDescription("An alliance and its members from the Last Asylum Tracker")
    .setDMPermission(false)
    .addStringOption((o) => o.setName("search").setDescription("The alliance tag, or its complete name").setMaxLength(40))
    .addIntegerOption((o) => o.setName("kingdom").setDescription("The Kingdom (default: ours)").setMinValue(1).setMaxValue(9999)),
);

export const farmsCommand = withHelp(
  new SlashCommandBuilder()
    .setName("farms")
    .setDescription("Players without an alliance tag with lots of resources: pick the one you attack")
    .setDMPermission(false),
);

/**
 * /rotation: this week's coachman schedule, for everyone in the channel. Not /schedule: Discord has its own command
 * of that name, which hides an app's /schedule.
 */
export const rotationCommand = withHelp(
  new SlashCommandBuilder()
    .setName("rotation")
    .setDescription("This week's coachman schedule: who drives and who guards on each day")
    .setDMPermission(false),
);

/** /faq: the reference texts of the linked sheets (how to drive, house rules), one to pick. */
function faqCommand(sheets: Sheets): CommandBuilder | undefined {
  const topics = FAQ_TEXTS.filter((k) => sheets[TEXTS[k].sheet]);
  if (!topics.length) return undefined;
  return withHelp(
    new SlashCommandBuilder()
      .setName("faq")
      .setDescription("Look something up: how to drive the coachman, the house rules")
      .setDMPermission(false)
      .addStringOption((o) =>
        o.setName("topic").setDescription("What you want to know").addChoices(...topics.map((k) => ({ name: TEXTS[k].label, value: k }))),
      ),
  );
}

/** The text /faq shows for a topic; only reference texts. */
export function faqText(topic: string | null): TextKey | undefined {
  return isTextKey(topic) && FAQ_TEXTS.includes(topic) ? topic : undefined;
}

const VOTES: readonly TextKey[] = ["nominees", "guards"];

/** The text a /lead subcommand shows: text and post only member texts, the vote only vote lists. */
export function leadText(subcommand: string, choice: string | null): TextKey | undefined {
  switch (subcommand) {
    case "text":
    case "post":
      return isTextKey(choice) && MEMBER_TEXTS.includes(choice) ? choice : undefined;
    case "driver":
    case "notice":
      return subcommand;
    case "vote":
      return isTextKey(choice) && VOTES.includes(choice) ? choice : undefined;
    default:
      return undefined;
  }
}

type CommandBuilder = { toJSON(): RESTPostAPIChatInputApplicationCommandsJSONBody };
type Sheets = Readonly<Partial<Record<SheetKey, string>>>;

const memberName = (o: SlashCommandStringOption, description: string) =>
  o.setName("name").setDescription(description).setAutocomplete(true).setMaxLength(60);

/**
 * /lead: everything for R4 and R5. Discord shows it only to members who may manage roles (a server admin can change
 * that under Integrations); Carlos still checks the rank on the member list before it does anything.
 */
function leadCommand(sheets: Sheets): CommandBuilder {
  const c = new SlashCommandBuilder()
    .setName("lead")
    .setDescription("R4 and R5: officer tools")
    .setDMPermission(false)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles);
  const postable = MEMBER_TEXTS.filter((k) => sheets[TEXTS[k].sheet]);
  if (postable.length) {
    const choices = postable.map((k) => ({ name: TEXTS[k].label, value: k }));
    c.addSubcommand((s) =>
      s
        .setName("text")
        .setDescription("A message for the alliance, only to you, ready to copy into the game")
        .addStringOption((o) => o.setName("what").setDescription("Which message").addChoices(...choices)),
    );
    c.addSubcommand((s) =>
      s
        .setName("post")
        .setDescription("Post a member text in the announcement channel for everyone (@here)")
        .addStringOption((o) => o.setName("what").setDescription("Which text").addChoices(...choices)),
    );
  }
  c.addSubcommand((s) =>
    s
      .setName("link")
      .setDescription("Set which member a Discord account is")
      .addUserOption((o) => o.setName("user").setDescription("The Discord account"))
      .addStringOption((o) => memberName(o, "The name on the alliance member list")),
  );
  if (websiteOf(sheets.members)) {
    c.addSubcommand((s) =>
      s
        .setName("key")
        .setDescription("A new login code for a member, to send them by in-game mail")
        .addStringOption((o) => memberName(o, "The name on the alliance member list")),
    );
  }
  if (sheets.coachman) {
    c.addSubcommand((s) => s.setName("driver").setDescription("The driver reminder to send on"));
    c.addSubcommand((s) => s.setName("notice").setDescription("The nominee notice"));
  }
  if (sheets.duel) {
    c.addSubcommand((s) => s.setName("drops").setDescription("Who scored fewer Alliance Duel points than the week before"));
  }
  if (sheets.siege) {
    c.addSubcommand((s) => s.setName("siege").setDescription("Make the Undead Siege defense plan now and post it here"));
    c.addSubcommand((s) => s.setName("siege-results").setDescription("Post the Report result card of the last Undead Siege here"));
  }
  if (sheets.stats) {
    c.addSubcommand((s) =>
      s
        .setName("vote")
        .setDescription("A vote list to send on")
        .addStringOption((o) => o.setName("which").setDescription("Which vote").addChoices(...VOTES.map((k) => ({ name: TEXTS[k].label, value: k })))),
    );
    c.addSubcommand((s) =>
      s
        .setName("stats")
        .setDescription("A member's full statistics: AD, donations, tracker, duties")
        .addStringOption((o) => memberName(o, "The name on the alliance member list")),
    );
    c.addSubcommand((s) =>
      s
        .setName("player")
        .setDescription("A player's combat card, only to you: squads, heroes, gear and what reports showed")
        .addStringOption((o) =>
          o.setName("name").setDescription("Name, or part of it: our members and players seen in reports").setAutocomplete(true).setMinLength(2).setMaxLength(60),
        ),
    );
  }
  for (const sub of c.options) if (sub instanceof SlashCommandSubcommandBuilder) withHelp(sub);
  return c;
}

/** What a command or "lead sub" needs; without it Carlos shows the help. */
const NEEDS: Readonly<Record<string, readonly (readonly string[])[]>> = {
  iam: [["name"]],
  tracker: [["name"]],
  alliance: [["search"]],
  whisper: [WHISPER_OPTIONS],
  faq: [["topic"]],
  "lead text": [["what"]],
  "lead post": [["what"]],
  "lead link": [["user"], ["name"]],
  "lead key": [["name"]],
  "lead vote": [["which"]],
  "lead stats": [["name"]],
  "lead player": [["name"]],
};

/**
 * True when a command should show its help: asked for with help: True, or something it needs is missing (each group
 * needs one of its options). `command` is "iam", or "lead post" for a /lead subcommand.
 */
export function wantsHelp(command: string, given: readonly { readonly name: string; readonly value?: unknown }[]): boolean {
  if (given.some((o) => o.name === HELP_OPTION && o.value === true)) return true;
  return (NEEDS[command] ?? []).some((group) => !given.some((o) => group.includes(o.name)));
}

/** /help: all commands, or one member command in detail. The /lead part shows only for officers, in the overview. */
function helpCommand(sheets: Sheets): CommandBuilder {
  const choices = memberHelp(sheets)
    .filter((e) => e.name !== "help")
    .map((e) => ({ name: `/${e.name}`, value: e.name }));
  return new SlashCommandBuilder()
    .setName("help")
    .setDescription("What each command is for; pick one to see how it works")
    .setDMPermission(false)
    .addStringOption((o) => o.setName("command").setDescription("The command to explain").addChoices(...choices));
}

/** The commands for this alliance: the sheet commands only for the sheets Carlos has a link to. */
export function buildCommands(sheets: Sheets): RESTPostAPIChatInputApplicationCommandsJSONBody[] {
  const list: CommandBuilder[] = [iamCommand, whisperCommand, recorderCommand];
  if (websiteOf(sheets.members)) list.push(loginCommand);
  if (sheets.members) list.push(farmsCommand);
  if (sheets.stats) list.push(playerCommand);
  if (sheets.duel) list.push(duelCommand);
  if (sheets.members) list.push(trackerCommand, allianceCommand);
  if (sheets.coachman) list.push(rotationCommand);
  const faq = faqCommand(sheets);
  if (faq) list.push(faq);
  list.push(helpCommand(sheets), leadCommand(sheets));
  return list.map((c) => c.toJSON());
}
