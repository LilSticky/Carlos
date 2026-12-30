import {
  ActionRowBuilder,
  ApplicationFlags,
  ButtonBuilder,
  ButtonStyle,
  Client,
  Events,
  GatewayIntentBits,
  MessageFlags,
  REST,
  Routes,
  StringSelectMenuBuilder,
  type APIEmbed,
  type AutocompleteInteraction,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Message,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import { sideLabel, type CardAnswer } from "../cards/card.js";
import { CARD_MENU, cardMessage, fetchCard as fetchPlayerCard, isPlayerCardComponent, playerCardComponent, type PlayerCardDeps } from "./player-card.js";
import { suggestPeople, type PeopleList } from "../cards/people.js";
import { scheduleEmbed } from "../cards/schedule.js";
import { readStats, statsEmbeds } from "../cards/stats.js";
import { dropsEmbed, duelEmbeds, readDuelDrops, readDuelHighlights } from "../cards/duel.js";
import type { Config } from "../config.js";
import { runExport, TEXTS, toMessages, type CallSheet, type TextKey } from "../exports/exports.js";
import { farmCard, farmOptions, farmsText, readFarmList, readHit, readRetrace, RESOURCES, type Farm, type FarmList } from "../farms/farms.js";
import { assignName, claimName, type IamDeps, type IamOutcome } from "../members/iam.js";
import { guessMembers, suggestMembers, type MemberList } from "../members/members.js";
import { SheetError } from "../sheet/sheet.js";
import type { UploadDeps } from "../uploads/upload.js";
import { pickPictures, sendUpload } from "../uploads/upload.js";
import type { UploadQueueStore } from "../storage/upload-queue-store.js";
import { attachmentsOf, RETRY_UPLOAD, retryRow, startUploadQueue, type UploadQueue } from "./upload-queue.js";
import { buildCommands, faqText, leadText, WHISPER_OPTIONS, wantsHelp } from "./commands.js";
import { findHelp, helpDetails, helpOverview } from "./help.js";
import { exportText, GUEST_TEXT, iamText, linkText, loginCodeText, recorderText, ownLoginCodeText, queuedText, uploadText, withRole } from "./texts.js";
import { loginCode, ownLoginCode } from "../members/login-code.js";
import { recorderKey } from "../recorder/recorder.js";
import { isOldSiegeButton } from "../siege/siege.js";
import { isKvkButton, kvkButton, startKvkBoard, type KvkDeps } from "./kvk-board.js";
import { startDailyBoard, type DailyDeps } from "./daily-board.js";
import { announce, HERE, noPing } from "./announce.js";
import { elixirButton, startElixirBoard, type ElixirDeps } from "./elixir-board.js";
import { ELIXIR_TEAM_A, ELIXIR_TEAM_B, ELIXIR_WITHDRAW } from "../elixir/elixir.js";
import { oldSiegeButton, startSiegeBoard, type SiegeDeps } from "./siege-board.js";
import {
  allianceEmbed,
  allianceNotFoundText,
  ambiguousText,
  matchOptions,
  playerNotFoundText,
  readAllianceAnswer,
  readPlayerAnswer,
  rosterOptions,
  type AllianceAnswer,
  type PlayerAnswer,
} from "../tracker/tracker.js";
import { sameIntel, suggestTracker, TRACKER_PICK, trackerArgs, trackerButtons, trackerEmbeds, updateUid } from "../tracker/lookup.js";
import { syncGuide, type GuideDeps } from "./guide-forum.js";
import type { LinkRequestStore } from "../storage/link-request-store.js";
import { LINK_APPROVE, LINK_DECLINE, linkRequestButton, requestLink, settleRequest, type LinkRequestDeps } from "./link-requests.js";
import type { RoleKeeper } from "./role-keeper.js";
import { closeWelcome, nameForm, ONBOARD_FORM, ONBOARD_GUEST, ONBOARD_LINK, ONBOARD_NAME, ONBOARD_TYPE, typeNameButton, welcome } from "./onboarding.js";
import { startRecorderWatch, type RecorderWatchDeps } from "./recorder-watch.js";
import { ALREADY_GONE, BACK, fill, FUCKOFF, fuckoffCommand, isOwner, LEAVING, NOT_YOURS, pick, SNUBS, Sulk, SULK_MS, SULKING } from "./fuckoff.js";

/** The buttons under /iam without a name: one per guessed member, the name after the prefix. */
const IAM_GUESS = "iam-guess:";

/** Littlegrayfoxy's /fuckoff: while Carlos sulks, Littlegrayfoxy's commands get a snub instead of an answer. */
const sulk = new Sulk();

export interface Wiring {
  readonly config: Config;
  readonly memberList: MemberList;
  /** Members and players seen in reports, for /player's autocomplete. */
  readonly people: PeopleList;
  readonly iam: IamDeps;
  readonly upload: UploadDeps;
  /** The posts of the upload channel whose pictures still have to go to the sheet. */
  readonly uploadQueue: UploadQueueStore;
  /** Asks a sheet's Bot.js; only sheets with a link in the config. */
  readonly callSheet: CallSheet;
  /** True when the Discord account is linked to an R4 or R5 of the member list. */
  readonly isOfficer: (discordId: string) => Promise<boolean>;
  /** The Undead Siege: the link to the help list; only with SIEGE_URL. */
  readonly siege?: SiegeDeps;
  /** The Elixir Scramble sign-up card: Team A, Team B, Withdraw; only with the web-app's elixir door. */
  readonly elixir?: ElixirDeps;
  /** The KvK vote card and the KvK Readiness card; only with KVK_URL. */
  readonly kvk?: KvkDeps;
  /** The daily caravan message in the announcement channel. */
  readonly daily?: DailyDeps;
  /** The guide forum: posts explaining Carlos, edited when they change; only with GUIDE_FORUM_ID. */
  readonly guide?: GuideDeps;
  /** LAP Recorder's uploads, posted in the upload channel like the members' own. */
  readonly recorderPosts?: RecorderWatchDeps;
  /** Keeps the roles R4, Member and Guest in step with the member list; only with the web-app's members door. */
  readonly roles?: RoleKeeper;
  /** The names newcomers picked that an R4 or R5 still has to confirm. */
  readonly linkRequests?: LinkRequestStore;
  readonly log: (line: string) => void;
}

const NO_PINGS = { parse: [] as never[] };

/**
 * Logs in, registers the slash commands on the alliance server (guild commands show up at once) and answers them,
 * plus screenshots posted in the upload channel. Reading attachments needs the Message Content intent, switched on
 * in the developer portal (Bot > Privileged Gateway Intents).
 */
export async function connect(w: Wiring): Promise<Client> {
  const rest = new REST().setToken(w.config.discordToken);
  // welcoming newcomers takes the Server Members intent; asked for while it is off, Discord would refuse the login
  const onboarding = !!w.roles && w.config.roleSync === "on";
  const seesJoins = onboarding && (await mayUseMembersIntent(rest, w.log));
  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
      ...(seesJoins ? [GatewayIntentBits.GuildMembers] : []),
    ],
  });
  w.roles?.attach(client);
  if (seesJoins) {
    client.on(Events.GuildMemberAdd, (m) => {
      if (m.guild.id !== w.config.guildId) return;
      void welcome(m, {
        channelId: w.config.welcomeChannelId,
        giveRole: async (id) => w.roles?.one(id, true),
        memberOf: (id) => w.iam.links.memberOf(id),
        log: w.log,
      }).catch((e: unknown) => w.log(`Welcome failed: ${String(e)}`));
    });
  }

  // the buffer between the upload channel and the sheet; it goes on with what a restart left queued
  let queue: UploadQueue | undefined;

  client.once(Events.ClientReady, (ready) => {
    w.log(`Carlos is online as ${ready.user.tag}.`);
    queue = startUploadQueue(ready, {
      upload: w.upload,
      store: w.uploadQueue,
      channelId: w.config.uploadChannelId,
      now: () => new Date(),
      log: w.log,
    });
    void w.memberList.fresh().catch((e: unknown) => w.log(`Member list not loaded: ${String(e)}`));
    // the boards post by themselves in the announcement channel (ANNOUNCE_CHANNEL_ID)
    if (w.siege?.channelId) startSiegeBoard(ready, w.siege);
    if (w.kvk?.channelId) startKvkBoard(ready, w.kvk);
    if (w.elixir?.channelId) startElixirBoard(ready, w.elixir);
    if (w.daily?.channelId) startDailyBoard(ready, w.daily);
    if (w.guide) void syncGuide(ready, w.guide).catch((e: unknown) => w.log(`Guide forum not updated: ${String(e)}`));
    if (w.recorderPosts) startRecorderWatch(ready, w.recorderPosts);
  });

  client.on(Events.InteractionCreate, (interaction) => {
    if (interaction.guildId !== w.config.guildId) return;
    if (interaction.isAutocomplete()) void autocomplete(interaction, w).catch((e: unknown) => w.log(`Autocomplete failed: ${String(e)}`));
    else if ((interaction.isButton() || interaction.isStringSelectMenu()) && isPlayerCardComponent(interaction.customId)) {
      void playerCardComponent(interaction, cardDeps(w)).catch((e: unknown) => w.log(`Player card failed: ${String(e)}`));
    } else if (interaction.isStringSelectMenu() && interaction.customId === CARD_MENU) {
      void pickCard(interaction, w).catch((e: unknown) => w.log(`Card menu failed: ${String(e)}`));
    } else if (interaction.isStringSelectMenu() && interaction.customId === ALLIANCE_ROSTER) {
      void pickRosterMember(interaction, w).catch((e: unknown) => w.log(`Alliance menu failed: ${String(e)}`));
    } else if (interaction.isStringSelectMenu() && interaction.customId === TRACKER_PICK) {
      void pickTracker(interaction, w).catch((e: unknown) => w.log(`Tracker menu failed: ${String(e)}`));
    } else if (interaction.isButton() && updateUid(interaction.customId)) {
      void updateTracker(interaction, w).catch((e: unknown) => w.log(`Tracker update failed: ${String(e)}`));
    } else if (interaction.isStringSelectMenu() && isFarmMenu(interaction.customId)) {
      void pickFarm(interaction, w).catch((e: unknown) => w.log(`Farm menu failed: ${String(e)}`));
    } else if (interaction.isButton() && interaction.customId.startsWith(FARM_HIT)) {
      void hitFarm(interaction, w).catch((e: unknown) => w.log(`Farm hit failed: ${String(e)}`));
    } else if (interaction.isButton() && interaction.customId.startsWith(RETRACE)) {
      void retrace(interaction, w).catch((e: unknown) => w.log(`Retrace failed: ${String(e)}`));
    } else if (interaction.isButton() && isKvkButton(interaction.customId) && w.kvk) {
      void kvkButton(interaction, w.kvk).catch((e: unknown) => w.log(`KvK answer failed: ${String(e)}`));
    } else if ((interaction.isButton() || interaction.isModalSubmit()) && isOldSiegeButton(interaction.customId) && w.siege) {
      void oldSiegeButton(interaction, w.siege).catch((e: unknown) => w.log(`Siege button failed: ${String(e)}`));
    } else if (interaction.isButton() && [ELIXIR_TEAM_A, ELIXIR_TEAM_B, ELIXIR_WITHDRAW].some((p) => interaction.customId.startsWith(p)) && w.elixir) {
      void elixirButton(interaction, w.elixir).catch((e: unknown) => w.log(`Elixir Scramble sign-up failed: ${String(e)}`));
    } else if (interaction.isButton() && interaction.customId.startsWith(IAM_GUESS)) {
      void iamGuessButton(interaction, w).catch((e: unknown) => w.log(`/iam guess failed: ${String(e)}`));
    } else if (interaction.isButton() && [LINK_APPROVE, LINK_DECLINE].some((p) => interaction.customId.startsWith(p)) && w.linkRequests) {
      void linkRequestButton(interaction, requestDeps(interaction.client, w, w.linkRequests)).catch((e: unknown) => w.log(`Link request failed: ${String(e)}`));
    } else if ((interaction.isButton() || interaction.isModalSubmit()) && interaction.customId.startsWith("onboard-")) {
      void onboard(interaction, w).catch((e: unknown) => w.log(`Onboarding failed: ${String(e)}`));
    } else if (interaction.isButton() && interaction.customId.startsWith(RETRY_UPLOAD)) {
      void retryUpload(interaction, queue).catch((e: unknown) => w.log(`Upload retry failed: ${String(e)}`));
    } else if (interaction.isChatInputCommand() && (interaction.commandName === FUCKOFF || sulking(interaction, w))) {
      void fuckoff(interaction, w).catch((e: unknown) => w.log(`/${interaction.commandName} (sulk) failed: ${String(e)}`));
    } else if (interaction.isChatInputCommand()) {
      void command(interaction, w).catch(async (e: unknown) => {
        w.log(`/${interaction.commandName} failed: ${String(e)}`);
        await fail(interaction, "Something went wrong. Please try again.").catch(() => undefined);
      });
    }
  });

  client.on(Events.MessageCreate, (message) => {
    if (message.author.bot || message.guildId !== w.config.guildId || message.channelId !== w.config.uploadChannelId) return;
    if (!message.attachments.size) return;
    void upload(message, w, queue).catch((e: unknown) => w.log(`Upload ${message.id} failed: ${String(e)}`));
  });

  await rest.put(Routes.applicationGuildCommands(w.config.appId, w.config.guildId), {
    body: [...buildCommands(w.config.sheets), fuckoffCommand.toJSON()],
  });
  await client.login(w.config.discordToken);
  return client;
}

async function autocomplete(interaction: AutocompleteInteraction, w: Wiring): Promise<void> {
  // Discord gives 3 seconds: answer from the cached list and refresh it in the background
  const typed = String(interaction.options.getFocused());
  if (interaction.commandName === "lead" && interaction.options.getSubcommand(false) === "player") {
    await interaction.respond(suggestPeople(w.people.peek(), typed)).catch(() => undefined);
    return;
  }
  if (interaction.commandName === "tracker") {
    await interaction.respond(suggestTracker(w.people.peek(), typed)).catch(() => undefined);
    return;
  }
  const cached = w.memberList.peek();
  void w.memberList.names().catch(() => undefined);
  let names = suggestMembers(cached, typed);
  if (interaction.commandName === "iam" && !typed.trim()) {
    // nothing typed yet: the names that look like the asker's Discord name first
    const guesses = guessMembers(cached, discordNames(interaction));
    names = [...guesses, ...cached.filter((n) => !guesses.includes(n))].slice(0, 25);
  }
  await interaction.respond(names.map((n) => ({ name: n, value: n }))).catch(() => undefined);
}

/** The asker's server nickname, display name and username, for guessing their member name. */
function discordNames(interaction: AutocompleteInteraction | ChatInputCommandInteraction | ButtonInteraction): (string | null | undefined)[] {
  const m = interaction.member;
  const nick = m && "nickname" in m ? m.nickname : m?.nick;
  return [nick, interaction.user.globalName, interaction.user.username];
}

/**
 * /iam without a name: Carlos guesses the member from the asker's Discord names and offers a button for each guess
 * (names linked to another account left out). No guess: the /iam help, with a word on why.
 */
async function iamGuess(interaction: ChatInputCommandInteraction | ButtonInteraction, w: Wiring): Promise<void> {
  const own = interaction.user.id;
  let names: string[];
  try {
    names = await w.iam.names();
  } catch (e) {
    await interaction.editReply(e instanceof SheetError ? e.message : "Something went wrong. Please try again.");
    return;
  }
  // as in claimName: a linked name on the member list stays, only an officer changes it
  const linked = w.iam.links.memberOf(own);
  if (linked && names.includes(linked)) {
    await interaction.editReply(iamText({ kind: "locked", member: linked }, w.config.uploadChannelId));
    return;
  }
  const guesses = guessMembers(
    names.filter((n) => !w.iam.links.holderOf(n, own) && (IAM_GUESS + n).length <= 100),
    discordNames(interaction),
  );
  if (!guesses.length) {
    const entry = findHelp("iam");
    await interaction.editReply({
      content: "Carlos could not find your Discord name on the member list. Press **Type my name**, or type it after **/iam name:** and pick it from the suggestions.",
      // a newcomer who pressed the welcome post's button did not ask how /iam works
      embeds: entry && !interaction.isButton() ? [helpDetails(entry)] : [],
      components: [new ActionRowBuilder<ButtonBuilder>().addComponents(typeNameButton())],
      allowedMentions: NO_PINGS,
    });
    return;
  }
  const question = guesses.length === 1 ? `Are you **${guesses[0]}**?` : "Which of these is you?";
  await interaction.editReply({
    content: `${question} Press your name. Not there? Press **Type my name**.`,
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        guesses.map((n) => new ButtonBuilder().setCustomId(IAM_GUESS + n).setLabel(n.slice(0, 80)).setStyle(ButtonStyle.Primary)),
      ),
      new ActionRowBuilder<ButtonBuilder>().addComponents(typeNameButton()),
    ],
    allowedMentions: NO_PINGS,
  });
}

/** The welcome posts whose newcomer is picking a name: their buttons go once that newcomer is linked. */
const openWelcomes = new Map<string, ButtonInteraction>();

function requestDeps(client: Client, w: Wiring, store: LinkRequestStore): LinkRequestDeps {
  return {
    store,
    channelId: w.config.linkRequestChannelId,
    answerChannelId: async () => w.config.welcomeChannelId ?? (await client.guilds.fetch(w.config.guildId)).systemChannelId ?? undefined,
    isOfficer: w.isOfficer,
    link: (id, member) => claimName(id, member, { ...w.iam, needsApproval: async () => false }),
    giveRole: async (id) => w.roles?.one(id),
    now: () => new Date(),
    log: w.log,
  };
}

/** The answer to a claimed name, with the Discord role that came with it, or the request to an R4 or R5. */
async function claimed(client: Client, discordId: string, outcome: IamOutcome, how: string, w: Wiring): Promise<string> {
  if (outcome.kind === "linked") w.log(`${discordId} is ${outcome.member} (${how}).`);
  if (outcome.kind === "pending" && !(w.linkRequests && (await requestLink(client, discordId, outcome.member, requestDeps(client, w, w.linkRequests))))) {
    return `I could not ask the officers. Please ask an R4 to link you as **${outcome.member}** with /lead link.`;
  }
  const has = outcome.kind === "linked" || outcome.kind === "unchanged";
  const role = has ? await w.roles?.one(discordId) : undefined;
  const post = has || outcome.kind === "pending" ? openWelcomes.get(discordId) : undefined;
  if (post) {
    openWelcomes.delete(discordId);
    await closeWelcome(post);
  }
  return withRole(iamText(outcome, w.config.uploadChannelId), role);
}

/** The buttons of a welcome post, and the form to type a name. */
async function onboard(interaction: ButtonInteraction | ModalSubmitInteraction, w: Wiring): Promise<void> {
  const id = interaction.customId;
  if (interaction.isButton() && id === ONBOARD_TYPE) {
    await interaction.showModal(nameForm());
    return;
  }
  if (interaction.isButton() && id.startsWith(ONBOARD_GUEST)) {
    await interaction.reply({ content: GUEST_TEXT, flags: MessageFlags.Ephemeral });
    await closeWelcome(interaction);
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  if (interaction.isButton() && id.startsWith(ONBOARD_LINK)) {
    if (id === ONBOARD_LINK + interaction.user.id) openWelcomes.set(interaction.user.id, interaction);
    await iamGuess(interaction, w);
  } else if (interaction.isModalSubmit() && id === ONBOARD_FORM) {
    const outcome = await claimName(interaction.user.id, interaction.fields.getTextInputValue(ONBOARD_NAME), w.iam);
    await interaction.editReply({ content: await claimed(interaction.client, interaction.user.id, outcome, "typed name", w), allowedMentions: NO_PINGS });
  }
}

/** Whether the Server Members intent is switched on in the developer portal. */
async function mayUseMembersIntent(rest: REST, log: (line: string) => void): Promise<boolean> {
  try {
    const app = (await rest.get(Routes.currentApplication())) as { flags?: number };
    const on = ApplicationFlags.GatewayGuildMembers | ApplicationFlags.GatewayGuildMembersLimited;
    if ((app.flags ?? 0) & on) return true;
    log("Newcomers are not welcomed: switch on Server Members Intent in the Discord developer portal (Bot), then restart Carlos.");
  } catch (e) {
    log(`Newcomers are not welcomed: ${e instanceof Error ? e.message : String(e)}`);
  }
  return false;
}

/** A button under /iam without a name: links the asker to that member, as /iam name: would. */
async function iamGuessButton(interaction: ButtonInteraction, w: Wiring): Promise<void> {
  await interaction.deferUpdate();
  const outcome = await claimName(interaction.user.id, interaction.customId.slice(IAM_GUESS.length), w.iam);
  await interaction.editReply({ content: await claimed(interaction.client, interaction.user.id, outcome, "/iam guess", w), components: [], embeds: [], allowedMentions: NO_PINGS });
}

/** True while Carlos sulks and the asker is Littlegrayfoxy. */
function sulking(interaction: ChatInputCommandInteraction, w: Wiring): boolean {
  return sulk.left(Date.now()) > 0 && isOwner(w.upload.memberOf(interaction.user.id), interaction.user.username);
}

/**
 * /fuckoff and Littlegrayfoxy's commands while Carlos sulks. Littlegrayfoxy sends Carlos away (a line in the
 * channel); while Carlos is gone, Littlegrayfoxy gets only a private snub. Anyone else gets a polite no.
 */
async function fuckoff(interaction: ChatInputCommandInteraction, w: Wiring): Promise<void> {
  const now = Date.now();
  const left = sulk.left(now);
  if (!isOwner(w.upload.memberOf(interaction.user.id), interaction.user.username)) {
    await interaction.reply({ content: pick(NOT_YOURS), flags: MessageFlags.Ephemeral, allowedMentions: NO_PINGS });
    return;
  }
  if (left > 0) {
    const line = interaction.commandName === FUCKOFF ? ALREADY_GONE : pick(SNUBS);
    await interaction.reply({ content: fill(line, left), flags: MessageFlags.Ephemeral, allowedMentions: NO_PINGS });
    return;
  }
  sulk.start(now);
  w.log(`Carlos sulks for 5 minutes (/fuckoff by ${interaction.user.id}).`);
  await interaction.reply({ content: pick(LEAVING), allowedMentions: NO_PINGS });
  // the status is only for show: a failure must not spoil the sulk
  const me = interaction.client.user;
  try {
    me.setPresence(SULKING);
  } catch (e) {
    w.log(`Sulking status not set: ${String(e)}`);
  }
  setTimeout(() => {
    try {
      me.setPresence(BACK);
    } catch (e) {
      w.log(`Status after sulking not reset: ${String(e)}`);
    }
  }, SULK_MS).unref();
}

/** Commands whose answer only the asker sees: linking, private screenshots, recorder keys and leadership. */
const PRIVATE_COMMANDS: ReadonlySet<string> = new Set(["iam", "whisper", "recorder", "login", "player", "duel", "faq", "lead"]);

/**
 * Shows an error or refusal only to the asker. A public answer's placeholder is removed first, so the channel
 * never keeps a failed command.
 */
async function fail(interaction: ChatInputCommandInteraction, content: string): Promise<void> {
  if (interaction.ephemeral) {
    await interaction.editReply({ content, allowedMentions: NO_PINGS });
    return;
  }
  await interaction.deleteReply().catch(() => undefined);
  await interaction.followUp({ content, flags: MessageFlags.Ephemeral, allowedMentions: NO_PINGS });
}

async function command(interaction: ChatInputCommandInteraction, w: Wiring): Promise<void> {
  const name = interaction.commandName;
  if (name === "help") {
    await help(interaction, w);
    return;
  }
  const sub = interaction.options.getSubcommand(false);
  const key = sub ? `${name} ${sub}` : name;
  const given = sub ? (interaction.options.data[0]?.options ?? []) : interaction.options.data;
  const entry = wantsHelp(key, given) ? findHelp(key) : undefined;
  if (entry) {
    await interaction.reply({ embeds: [helpDetails(entry)], flags: MessageFlags.Ephemeral, allowedMentions: NO_PINGS });
    return;
  }
  // member commands that only show alliance texts or cards answer in the channel for everyone
  await interaction.deferReply(PRIVATE_COMMANDS.has(name) ? { flags: MessageFlags.Ephemeral } : {});
  if (name === "iam") {
    const typed = interaction.options.getString("name");
    if (!typed?.trim()) {
      await iamGuess(interaction, w);
      return;
    }
    const outcome = await claimName(interaction.user.id, typed, w.iam);
    await interaction.editReply({ content: await claimed(interaction.client, interaction.user.id, outcome, "/iam", w), allowedMentions: NO_PINGS });
  } else if (name === "whisper") {
    await whisper(interaction, w);
  } else if (name === "login") {
    const outcome = await ownLoginCode(interaction.user.id, {
      memberOf: (id) => w.upload.memberOf(id),
      callSheet: w.callSheet,
      membersUrl: w.config.sheets.members,
    });
    // the code itself never goes to the log
    if (outcome.kind === "code") w.log(`/login: new login code for ${outcome.member}.`);
    if (outcome.kind === "failed") w.log(`/login ${interaction.user.id}: ${outcome.error}`);
    await interaction.editReply({ content: ownLoginCodeText(outcome), allowedMentions: NO_PINGS });
  } else if (name === "recorder") {
    const outcome = await recorderKey(interaction.user.id, interaction.options.getBoolean("off") ?? false, {
      memberOf: (id) => w.upload.memberOf(id),
      callSheet: w.callSheet,
      membersUrl: w.config.sheets.members,
    });
    if (outcome.kind === "key" || outcome.kind === "revoked") w.log(`/recorder ${outcome.kind} for ${outcome.member}.`);
    if (outcome.kind === "failed") w.log(`/recorder ${interaction.user.id}: ${outcome.error}`);
    await interaction.editReply(recorderText(outcome));
  } else if (name === "farms") {
    await farms(interaction, w);
  } else if (name === "player") {
    await player(interaction, w);
  } else if (name === "duel") {
    await duel(interaction, w);
  } else if (name === "tracker") {
    await tracker(interaction, w);
  } else if (name === "alliance") {
    await alliance(interaction, w);
  } else if (name === "lead") {
    await lead(interaction, w);
  } else if (name === "rotation") {
    await rotation(interaction, w);
  } else if (name === "faq") {
    const text = faqText(interaction.options.getString("topic"));
    if (text) await showText(interaction, text, false, officerCheck(interaction, w), w, false);
    else await interaction.editReply("Pick one of the offered topics.");
  }
}

/** /help: one command in detail, or all of them; the /lead part only for R4 and R5. Only the asker sees it. */
async function help(interaction: ChatInputCommandInteraction, w: Wiring): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const entry = findHelp(interaction.options.getString("command") ?? "");
  const embed = entry ? helpDetails(entry) : helpOverview(w.config.sheets, await officerCheck(interaction, w)());
  await interaction.editReply({ embeds: [embed], allowedMentions: NO_PINGS });
}

/** Asks once per command whether the asker is an R4 or R5. */
function officerCheck(interaction: ChatInputCommandInteraction, w: Wiring): () => Promise<boolean> {
  let officer: Promise<boolean> | undefined;
  return () => (officer ??= w.isOfficer(interaction.user.id).catch(() => false));
}

/** /lead: only for R4 and R5 on the member list, whoever Discord shows it to. */
async function lead(interaction: ChatInputCommandInteraction, w: Wiring): Promise<void> {
  const isOfficer = officerCheck(interaction, w);
  if (!(await isOfficer())) {
    await interaction.editReply(exportText({ kind: "officers-only" }));
    return;
  }
  const sub = interaction.options.getSubcommand();
  if (sub === "link") {
    const user = interaction.options.getUser("user", true);
    const outcome = await assignName(user.id, interaction.options.getString("name", true), w.iam);
    if (outcome.kind === "linked") w.log(`${user.id} is ${outcome.member} (/lead link by ${interaction.user.id}).`);
    const role = outcome.kind === "linked" ? await w.roles?.one(user.id) : undefined;
    if (outcome.kind === "linked" && w.linkRequests) {
      await settleRequest(interaction.client, user.id, interaction.user.id, outcome.member, requestDeps(interaction.client, w, w.linkRequests));
    }
    await interaction.editReply(withRole(linkText(outcome, user.id), role));
  } else if (sub === "key") {
    const outcome = await loginCode(interaction.user.id, interaction.options.getString("name", true).trim(), {
      memberOf: (id) => w.upload.memberOf(id),
      callSheet: w.callSheet,
      membersUrl: w.config.sheets.members,
    });
    // the code itself never goes to the log
    if (outcome.kind === "code") w.log(`/lead key: new login code for ${outcome.member} by ${interaction.user.id}.`);
    else w.log(`/lead key by ${interaction.user.id}: ${outcome.error}`);
    await interaction.editReply({ content: loginCodeText(outcome), allowedMentions: NO_PINGS });
  } else if (sub === "stats") {
    await stats(interaction, w);
  } else if (sub === "drops") {
    await drops(interaction, w);
  } else if (sub === "player") {
    await showCard(interaction, interaction.options.getString("name", true).trim(), true, w);
  } else {
    const text = leadText(sub, interaction.options.getString("what") ?? interaction.options.getString("which"));
    if (!text) {
      await interaction.editReply("Pick one of the offered texts.");
      return;
    }
    await showText(interaction, text, sub === "post", isOfficer, w);
  }
}

/** The three farm menus are "farm:grain", "farm:timber" and "farm:herb"; lists posted before them use "farm". */
const FARM_MENU = "farm";
const RETRACE = "retrace:";
const FARM_HIT = "farmhit:";

function isFarmMenu(customId: string): boolean {
  return customId === FARM_MENU || customId.startsWith(`${FARM_MENU}:`);
}

/** The public /farms list a farm was picked from, so Hit can redraw it. */
const farmLists = new Map<string, Message>();

/** Asks Alliance Members for one action (farms, tracker lookups); the answer, or the error text to show. */
async function membersCall<T>(action: string, args: Record<string, unknown>, read: (raw: unknown) => T | undefined, w: Wiring): Promise<T | string> {
  try {
    const answer = read(await w.callSheet("members", action, args));
    if (answer) return answer;
    w.log(`Alliance Members ${action}: sent an answer Carlos cannot read.`);
    return "The sheet sent an answer Carlos cannot read.";
  } catch (e) {
    if (e instanceof SheetError && e.setup) w.log(`Alliance Members ${action}: ${e.message}`);
    return e instanceof SheetError ? e.message : "Something went wrong. Please try again.";
  }
}

/** The list and, while farms are ready, a menu per resource (most grain, timber, herb) to pick the one you attack. */
function farmsMessage(list: FarmList): { content: string; components: ActionRowBuilder<StringSelectMenuBuilder>[] } {
  const components = RESOURCES.map((r) => ({ r, options: farmOptions(list, r) }))
    .filter(({ options }) => options.length)
    .map(({ r, options }) =>
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder().setCustomId(`${FARM_MENU}:${r}`).setPlaceholder(`Most ${r}: I attack this farm`).addOptions(options),
      ),
    );
  return { content: toMessages([farmsText(list)], false)[0] ?? "", components };
}

/** The buttons under one farm: Hit while it is ready or held, and Gone? Retrace unless it is in an alliance (the key rides in them). */
function farmButtons(f: Farm): ActionRowBuilder<ButtonBuilder>[] {
  const buttons: ButtonBuilder[] = [];
  if (f.status === "Ready" || f.status === "Reserved") {
    buttons.push(new ButtonBuilder().setCustomId((FARM_HIT + f.key).slice(0, 100)).setLabel("Hit").setStyle(ButtonStyle.Danger));
  }
  if (f.status !== "Tagged") {
    buttons.push(new ButtonBuilder().setCustomId((RETRACE + f.key).slice(0, 100)).setLabel("Gone? Retrace").setStyle(ButtonStyle.Secondary));
  }
  return buttons.length ? [new ActionRowBuilder<ButtonBuilder>().addComponents(buttons)] : [];
}

/** Redraws a public /farms list, when Carlos still knows it. */
async function redrawFarms(message: Message | undefined, w: Wiring): Promise<void> {
  if (!message) return;
  const list = await membersCall("farms", {}, readFarmList, w);
  if (typeof list !== "string") await message.edit({ ...farmsMessage(list), allowedMentions: NO_PINGS }).catch(() => undefined);
}

/** /farms: the farms without an alliance tag, for everyone in the channel, with the menu to pick one. */
async function farms(interaction: ChatInputCommandInteraction, w: Wiring): Promise<void> {
  const list = await membersCall("farms", {}, readFarmList, w);
  if (typeof list === "string") {
    await fail(interaction, list);
    return;
  }
  await interaction.editReply({ ...farmsMessage(list), allowedMentions: NO_PINGS });
}

/**
 * A menu under /farms: the asker wants to attack that farm. It is reserved under their member name for a while
 * (so others pick another), the list is redrawn, and a private message with the farm, Hit and Retrace follows.
 */
async function pickFarm(interaction: StringSelectMenuInteraction, w: Wiring): Promise<void> {
  const member = w.upload.memberOf(interaction.user.id);
  if (!member) {
    await interaction.reply({ content: "Who are you in the game? Tell me once with **/iam**, then pick the farm again.", flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.deferUpdate();
  const farm = await membersCall("reserve", { key: interaction.values[0] ?? "", by: member }, readHit, w);
  const list = await membersCall("farms", {}, readFarmList, w);
  if (typeof list !== "string") await interaction.editReply({ ...farmsMessage(list), allowedMentions: NO_PINGS });
  if (typeof farm === "string") {
    await interaction.followUp({ content: farm, flags: MessageFlags.Ephemeral });
    return;
  }
  farmLists.set(farm.key, interaction.message);
  w.log(`Farm ${farm.key} reserved by ${member}.`);
  const minutes = typeof list === "string" ? undefined : list.reserveMinutes;
  await interaction.followUp({
    content: farmCard(farm, `**${farm.player}** is reserved for you${minutes ? ` for ${minutes} minutes` : ""}.`),
    components: farmButtons(farm),
    flags: MessageFlags.Ephemeral,
    allowedMentions: NO_PINGS,
  });
}

/** Hit under a picked farm: the asker attacks now, so it goes on cooldown under their name and the list is redrawn. */
async function hitFarm(interaction: ButtonInteraction, w: Wiring): Promise<void> {
  const member = w.upload.memberOf(interaction.user.id);
  if (!member) {
    await interaction.reply({ content: "Who are you in the game? Tell me once with **/iam**, then press Hit again.", flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.deferUpdate();
  const key = interaction.customId.slice(FARM_HIT.length);
  const farm = await membersCall("hit", { key, by: member }, readHit, w);
  if (typeof farm === "string") {
    await interaction.followUp({ content: farm, flags: MessageFlags.Ephemeral });
    return;
  }
  w.log(`Farm ${farm.key} hit by ${member}.`);
  await interaction.editReply({ content: farmCard(farm, `Hit! **${farm.player}** is on cooldown now.`), components: farmButtons(farm), allowedMentions: NO_PINGS });
  await redrawFarms(farmLists.get(farm.key), w);
  farmLists.delete(farm.key);
}

/** Gone? Retrace: the tracker looks the player up live; the message shows where the farm went. */
async function retrace(interaction: ButtonInteraction, w: Wiring): Promise<void> {
  await interaction.deferUpdate();
  const key = interaction.customId.slice(RETRACE.length);
  const r = await membersCall("retrace", { key }, readRetrace, w);
  if (typeof r === "string") {
    await interaction.followUp({ content: r, flags: MessageFlags.Ephemeral });
    return;
  }
  w.log(`Farm ${key} retraced by ${interaction.user.id}: ${r.outcome}.`);
  await interaction.editReply({
    content: farmCard(r.farm, r.text),
    components: farmButtons(r.farm),
    allowedMentions: NO_PINGS,
  });
}

/** What the card's buttons need from the wiring. */
function cardDeps(w: Wiring): PlayerCardDeps {
  return { callSheet: w.callSheet, isOfficer: w.isOfficer, memberOf: (id) => w.iam.links.memberOf(id), log: w.log };
}

/** Asks Alliance Statistics for a card; the error text when it cannot. */
const fetchCard = (query: string, w: Wiring, asker?: string) => fetchPlayerCard(query, cardDeps(w), false, asker);

/** /player: the asker's own combat card, under the name linked with /iam, only to them. */
async function player(interaction: ChatInputCommandInteraction, w: Wiring): Promise<void> {
  const member = w.upload.memberOf(interaction.user.id);
  if (!member) {
    await interaction.editReply("Carlos does not know who you are in the game yet. Tell him once with **/iam**, then try again.");
    return;
  }
  await showCard(interaction, member, false, w);
}

/**
 * Shows a combat card privately. /player asks for the asker's own name and takes only that player; /lead player
 * (`search`) takes the best match of a name or part of it, with the menu to the other matches.
 */
async function showCard(interaction: ChatInputCommandInteraction, query: string, search: boolean, w: Wiring): Promise<void> {
  // always a private answer, so the card may carry the asker's intel
  const card = await fetchCard(query, w, interaction.user.id);
  if (typeof card === "string") {
    await fail(interaction, card);
    return;
  }
  const own = !search && card.player && card.player.name.toLowerCase() !== query.toLowerCase() ? undefined : card.player;
  if (!own) {
    await fail(interaction, search
      ? `No player found for **${query}**: not on the member list and not seen in any report.`
      : `No combat card for **${query}** yet: the sheets have no Might, squads or reports for you so far.`);
    return;
  }
  await interaction.editReply({ ...cardMessage(card, "overview", search), allowedMentions: NO_PINGS });
}

/**
 * The menu under a card: the one who asked for the card switches it in place; anyone else gets the picked card
 * only for themselves, so a shared card never changes under its asker.
 */
async function pickCard(interaction: StringSelectMenuInteraction, w: Wiring): Promise<void> {
  const own = interaction.message.interactionMetadata?.user.id === interaction.user.id || interaction.message.flags.has(MessageFlags.Ephemeral);
  if (own) await interaction.deferUpdate();
  else await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const picked = interaction.values[0] ?? "";
  // cards of other players are for R4 and R5 only (/lead player); old public /player cards still carry this menu
  if (picked.toLowerCase() !== (w.upload.memberOf(interaction.user.id) ?? "").toLowerCase() && !(await w.isOfficer(interaction.user.id).catch(() => false))) {
    const content = "You can only look at your own card: **/player**.";
    if (own) await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
    else await interaction.editReply(content);
    return;
  }
  // the intel parts only when the answer stays private: an old public card is switched without them
  const card = await fetchCard(picked, w, !own || interaction.message.flags.has(MessageFlags.Ephemeral) ? interaction.user.id : undefined);
  if (typeof card === "string" || !card.player) {
    const content = typeof card === "string" ? card : "That player is gone from the sheets.";
    if (own) await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
    else await interaction.editReply(content);
    return;
  }
  await interaction.editReply({ ...cardMessage(card, "overview", true), allowedMentions: NO_PINGS });
}

/** The member menu under an /alliance card (the id it had when /whois existed, so older cards still work). */
const ALLIANCE_ROSTER = "whois:roster";

/** One select menu row. */
function menuRow(id: string, placeholder: string, options: { label: string; value: string; description: string }[]): ActionRowBuilder<StringSelectMenuBuilder> {
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder().setCustomId(id).setPlaceholder(placeholder).addOptions(options),
  );
}

/** /alliance: an alliance with its roster from the tracker, and a menu to look a member up. */
async function alliance(interaction: ChatInputCommandInteraction, w: Wiring): Promise<void> {
  const search = (interaction.options.getString("search") ?? "").trim();
  const kingdom = interaction.options.getInteger("kingdom");
  const answer: AllianceAnswer | string = await membersCall("trackerAlliance", kingdom ? { search, kingdom: String(kingdom) } : { search }, readAllianceAnswer, w);
  if (typeof answer === "string" || answer.kind === "not-found") {
    await fail(interaction, typeof answer === "string" ? answer : allianceNotFoundText(search, answer.kingdom));
    return;
  }
  const options = rosterOptions(answer.alliance);
  const more = answer.alliance.roster.length > options.length ? ` (the first ${options.length})` : "";
  await interaction.editReply({
    embeds: [allianceEmbed(answer.alliance)],
    components: options.length ? [menuRow(ALLIANCE_ROSTER, `Look up a member${more}`, options)] : [],
    allowedMentions: NO_PINGS,
  });
}

/** The member menu under an /alliance card: the picked member's /tracker card, only for the one who picked. */
async function pickRosterMember(interaction: StringSelectMenuInteraction, w: Wiring): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const args = { uid: interaction.values[0] ?? "" };
  const answer = await membersCall("trackerPlayer", args, readPlayerAnswer, w);
  const message = typeof answer === "string" ? answer : await trackerMessage(answer, args, w);
  await interaction.editReply(typeof message === "string" ? message : { ...message, allowedMentions: NO_PINGS });
}

/**
 * A /tracker card for one tracker answer: the player with what the sheets know about them and the Update button, or
 * the pick list when several share the name, or the text why there is none. The sheets' card is only asked for once
 * the tracker has found the player; without Alliance Statistics, or when it fails, the card has the tracker only.
 */
async function trackerMessage(
  answer: PlayerAnswer,
  args: Record<string, string>,
  w: Wiring,
): Promise<{ content: string; embeds: APIEmbed[]; components: ReturnType<typeof trackerButtons>[] | ActionRowBuilder<StringSelectMenuBuilder>[] } | string> {
  if (answer.kind === "not-found" || (answer.kind === "ambiguous" && !answer.matches.length)) return playerNotFoundText(args);
  if (answer.kind === "ambiguous") {
    return { content: ambiguousText(args.name ?? "", answer.matches), embeds: [], components: [menuRow(TRACKER_PICK, "Pick the player", matchOptions(answer.matches))] };
  }
  const p = answer.player;
  let card: CardAnswer | undefined;
  if (w.config.sheets.stats && p.name) {
    const got = await fetchCard(p.name, w);
    if (typeof got !== "string" && sameIntel(p, got)) card = got;
  }
  return { content: "", embeds: trackerEmbeds(p, card), components: p.uid ? [trackerButtons(p)] : [] };
}

/** /tracker: a player from the tracker by name (or the uid of a suggestion), with what the sheets know, for everyone. */
async function tracker(interaction: ChatInputCommandInteraction, w: Wiring): Promise<void> {
  const args = trackerArgs(interaction.options.getString("name") ?? "", w.people.peek(), interaction.options.getInteger("kingdom") ?? undefined);
  if (!args) {
    await fail(interaction, "Give the player's name.");
    return;
  }
  const answer = await membersCall("trackerPlayer", args, readPlayerAnswer, w);
  const message = typeof answer === "string" ? answer : await trackerMessage(answer, args, w);
  if (typeof message === "string") {
    await fail(interaction, message);
    return;
  }
  await interaction.editReply({ ...message, allowedMentions: NO_PINGS });
}

/**
 * The pick list under /tracker: the asker gets the picked player in place of the list; anyone else gets it only
 * for themselves.
 */
async function pickTracker(interaction: StringSelectMenuInteraction, w: Wiring): Promise<void> {
  const own = interaction.message.interactionMetadata?.user.id === interaction.user.id || interaction.message.flags.has(MessageFlags.Ephemeral);
  if (own) await interaction.deferUpdate();
  else await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const args = { uid: interaction.values[0] ?? "" };
  const answer = await membersCall("trackerPlayer", args, readPlayerAnswer, w);
  const message = typeof answer === "string" ? answer : await trackerMessage(answer, args, w);
  if (typeof message === "string") {
    if (own) await interaction.followUp({ content: message, flags: MessageFlags.Ephemeral });
    else await interaction.editReply(message);
    return;
  }
  await interaction.editReply({ ...message, allowedMentions: NO_PINGS });
}

/**
 * Update under a /tracker card: asks the tracker again (fresh, not its copy of up to an hour) and the sheets, and
 * changes the card in place. Anyone may press it: everyone sees the same, now newer, card.
 */
async function updateTracker(interaction: ButtonInteraction, w: Wiring): Promise<void> {
  const uid = updateUid(interaction.customId) ?? "";
  await interaction.deferUpdate();
  const answer = await membersCall("trackerPlayer", { uid, fresh: true }, readPlayerAnswer, w);
  const message = typeof answer === "string" ? answer : await trackerMessage(answer, { uid }, w);
  if (typeof message === "string") {
    await interaction.followUp({ content: message, flags: MessageFlags.Ephemeral });
    return;
  }
  w.log(`/tracker ${uid} updated by ${interaction.user.id}.`);
  await interaction.editReply({ ...message, allowedMentions: NO_PINGS });
}

/** /lead stats: a member's full statistics as tables, seen only by the asker (lead() checked the rank). */
/** /duel: the asker's own Alliance Duel figures and next steps, and who stands out; only to the asker. */
async function duel(interaction: ChatInputCommandInteraction, w: Wiring): Promise<void> {
  const member = w.upload.memberOf(interaction.user.id);
  if (!member) {
    await interaction.editReply("Carlos does not know who you are in the game yet. Tell him once with **/iam**, then try again.");
    return;
  }
  const answer = await askDuel(interaction, w, "/duel", "highlights", { name: member }, readDuelHighlights);
  if (answer) await interaction.editReply({ embeds: duelEmbeds(answer), allowedMentions: NO_PINGS });
}

/** /lead drops: who scored fewer Alliance Duel points than the week before, for R4 and R5 only (lead checked it). */
async function drops(interaction: ChatInputCommandInteraction, w: Wiring): Promise<void> {
  const answer = await askDuel(interaction, w, "/lead drops", "performance", {}, readDuelDrops);
  if (!answer) return;
  w.log(`/lead drops by ${interaction.user.id}.`);
  await interaction.editReply({ embeds: [dropsEmbed(answer)], allowedMentions: NO_PINGS });
}

/** One read of the web-app's Alliance Duel door; a refusal or an unreadable answer is said to the asker. */
async function askDuel<T>(
  interaction: ChatInputCommandInteraction,
  w: Wiring,
  what: string,
  action: string,
  args: Record<string, unknown>,
  read: (raw: unknown) => T | undefined,
): Promise<T | undefined> {
  let raw: unknown;
  try {
    raw = await w.callSheet("duel", action, args);
  } catch (e) {
    if (e instanceof SheetError && e.setup) w.log(`${what}: ${e.message}`);
    await interaction.editReply(e instanceof SheetError ? e.message : "Something went wrong. Please try again.");
    return undefined;
  }
  const answer = read(raw);
  if (!answer) {
    w.log(`${what}: the web-app sent an answer Carlos cannot read.`);
    await interaction.editReply("The web-app sent an answer Carlos cannot read.");
  }
  return answer;
}

async function stats(interaction: ChatInputCommandInteraction, w: Wiring): Promise<void> {
  const name = interaction.options.getString("name", true).trim();
  let raw: unknown;
  try {
    raw = await w.callSheet("stats", "stats", { name });
  } catch (e) {
    if (e instanceof SheetError && e.setup) w.log(`/lead stats: ${e.message}`);
    await interaction.editReply(e instanceof SheetError ? e.message : "Something went wrong. Please try again.");
    return;
  }
  const answer = readStats(raw);
  if (!answer) {
    w.log("/lead stats: Alliance Statistics sent an answer Carlos cannot read.");
    await interaction.editReply("The sheet sent an answer Carlos cannot read.");
    return;
  }
  w.log(`/lead stats ${answer.name} by ${interaction.user.id}.`);
  await interaction.editReply({ embeds: statsEmbeds(answer), allowedMentions: NO_PINGS });
}

/**
 * Shows a text to the asker, or posts it in the channel (officers only, checked by runExport). `codeBlock`: in-game
 * chat texts shown to copy go into code blocks; /faq shows its reference texts as plain text to read.
 */
async function showText(
  interaction: ChatInputCommandInteraction,
  key: TextKey,
  post: boolean,
  isOfficer: () => Promise<boolean>,
  w: Wiring,
  codeBlock = !post && !TEXTS[key].discord,
): Promise<void> {
  const def = TEXTS[key];
  const outcome = await runExport(def, { post, isOfficer }, w.callSheet);
  if (outcome.kind === "failed" && outcome.setup) w.log(`/${interaction.commandName} ${def.key}: ${outcome.error}`);
  if (outcome.kind === "shown" && post) w.log(`${def.key} posted by ${interaction.user.id}.`);
  if (outcome.kind !== "shown") {
    await fail(interaction, exportText(outcome));
    return;
  }
  const channelId = w.config.announceChannelId;
  if (post && channelId) {
    // announcements go to the announcement channel with @here, wherever /lead post was typed
    const [first = "", ...rest] = toMessages(outcome.parts, codeBlock, 2000 - HERE.length - 1);
    await announce(interaction.client, channelId, { content: `${HERE}\n${noPing(first)}` }, true);
    for (const content of rest) await announce(interaction.client, channelId, { content }, false);
    await interaction.editReply(`${exportText(outcome)} In <#${channelId}>.`);
    return;
  }
  await interaction.editReply(exportText(outcome));
  // follow-ups are seen by whoever saw the first message (a /lead or /faq answer stays with the asker)
  const quiet = !post && interaction.ephemeral === true;
  const messages = toMessages(outcome.parts, codeBlock);
  for (const content of messages) {
    await interaction.followUp(quiet ? { content, flags: MessageFlags.Ephemeral, allowedMentions: NO_PINGS } : { content, allowedMentions: NO_PINGS });
  }
}

/**
 * /rotation: the weekly schedule as a card for everyone in the channel. A sheet that sends no days yet (an older
 * deployment) gets its text shown instead.
 */
async function rotation(interaction: ChatInputCommandInteraction, w: Wiring): Promise<void> {
  const def = TEXTS.schedule;
  const outcome = await runExport(def, { post: false, isOfficer: officerCheck(interaction, w) }, w.callSheet);
  if (outcome.kind === "failed" && outcome.setup) w.log(`/rotation: ${outcome.error}`);
  if (outcome.kind !== "shown") {
    await fail(interaction, exportText(outcome));
    return;
  }
  if (!outcome.schedule) {
    await showText(interaction, "schedule", false, officerCheck(interaction, w), w, false);
    return;
  }
  const embeds = [scheduleEmbed(outcome.schedule)];
  if (outcome.draft) {
    // a draft may still change: only the officer who asked sees it, never the channel
    await interaction.deleteReply().catch(() => undefined);
    await interaction.followUp({ content: exportText(outcome), embeds, flags: MessageFlags.Ephemeral, allowedMentions: NO_PINGS });
    return;
  }
  await interaction.editReply({ embeds, allowedMentions: NO_PINGS });
}

/** The first message as the deferred reply, the rest as follow-ups, all only for the asker. */
async function send(interaction: ChatInputCommandInteraction, messages: readonly string[]): Promise<void> {
  const [first, ...rest] = messages;
  await interaction.editReply({ content: first ?? "Nothing to show.", allowedMentions: NO_PINGS });
  for (const content of rest) await interaction.followUp({ content, flags: MessageFlags.Ephemeral, allowedMentions: NO_PINGS });
}

/** Like a post in the upload channel, but the pictures and Carlos's answer are seen only by the sender. */
async function whisper(interaction: ChatInputCommandInteraction, w: Wiring): Promise<void> {
  const attachments = WHISPER_OPTIONS.flatMap((name) => {
    const a = interaction.options.getAttachment(name);
    return a ? [{ url: a.url, name: a.name, contentType: a.contentType, size: a.size }] : [];
  });
  const outcome = await sendUpload({ authorId: interaction.user.id, messageId: interaction.id, attachments }, w.upload);
  if (outcome.kind === "failed" && outcome.setup) w.log(`/whisper ${interaction.id}: ${outcome.error}`);
  await interaction.editReply({
    content: uploadText(outcome) ?? "None of these files is a screenshot. Nothing was sent.",
    allowedMentions: NO_PINGS,
  });
}

/**
 * Screenshots posted in the upload channel go into the upload queue (upload-queue.ts), which sends them to the
 * sheet one upload after the other and answers under the post: ⏳ while they wait, then ✅ or ❌ and a reply.
 * Who has not said who they are hears it at once, because no waiting fixes that.
 */
async function upload(message: Message, w: Wiring, queue: UploadQueue | undefined): Promise<void> {
  if (!queue || !pickPictures(attachmentsOf(message)).pictures.length) return; // a chat line: say nothing
  if (!w.upload.memberOf(message.author.id)) {
    await message.react("❌").catch(() => undefined);
    await message.reply({
      content: uploadText({ kind: "not-linked" }, true) ?? "",
      components: [retryRow(message.id)],
      allowedMentions: { repliedUser: true },
    });
    return;
  }
  await message.react("⏳").catch(() => undefined);
  queue.add(message, message.id);
}

/**
 * Retry under a failed upload: only its sender may press it. The same pictures are queued again under the press's
 * ID, and Carlos's reply shows how it went.
 */
async function retryUpload(interaction: ButtonInteraction, queue: UploadQueue | undefined): Promise<void> {
  if (!queue) return;
  const postId = interaction.customId.slice(RETRY_UPLOAD.length);
  const post = await interaction.channel?.messages.fetch(postId).catch(() => undefined);
  if (!post) {
    await interaction.update({ content: "The screenshots' post is gone. Post them again.", components: [] });
    return;
  }
  if (post.author.id !== interaction.user.id) {
    await interaction.reply({ content: "Only the one who posted these screenshots can retry.", flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.update({ content: queuedText(), components: [], allowedMentions: NO_PINGS });
  await post.react("⏳").catch(() => undefined);
  queue.add(post, interaction.id, interaction.message.id);
}
