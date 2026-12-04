import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Client,
  type ModalSubmitInteraction,
} from "discord.js";
import type { CallSheet } from "../exports/exports.js";
import { SheetError } from "../sheet/sheet.js";
import {
  dueNow,
  FORM_HELD,
  FORM_REINFORCED,
  inviteEmbed,
  partText,
  planEmbeds,
  planHelpers,
  publicPlanEmbed,
  readHeld,
  readJoin,
  readLeave,
  readNext,
  readPart,
  readPlan,
  readResult,
  readResults,
  resultEmbed,
  resultFields,
  resultReply,
  SIEGE_BUTTON,
  SIEGE_FORM,
  SIEGE_LEAVE,
  SIEGE_PART,
  SIEGE_RESULT,
  stamp,
  type NextSiege,
  type SiegePlan,
  type SiegeResults,
} from "../siege/siege.js";
import type { SiegeStore } from "../storage/siege-store.js";
import { announce, HERE } from "./announce.js";

export interface SiegeDeps {
  readonly callSheet: CallSheet;
  readonly store: SiegeStore;
  /** The announcement channel: the invitation and the plan. */
  readonly channelId: string;
  /** The member a Discord account is linked to. */
  readonly memberOf: (discordId: string) => string | undefined;
  /** A Discord account linked to a member, for mentions. */
  readonly discordOf: (member: string) => string | undefined;
  readonly now: () => Date;
  readonly log: (line: string) => void;
}

const TICK_MS = 60_000;
const ASK_MS = 5 * 60_000;

function participateRow(run: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(SIEGE_BUTTON + run).setLabel("Participate").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(SIEGE_LEAVE + run).setLabel("Stay out").setStyle(ButtonStyle.Secondary),
  );
}

/** Show my part under the public plan card: each member's own orders, privately. */
function partRow(run: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(SIEGE_PART + run).setLabel("Show my part").setStyle(ButtonStyle.Primary),
  );
}

/** The plan card everybody sees: no orders, no names; the members whose squads are needed are mentioned. */
function publicPlan(plan: SiegePlan, d: SiegeDeps) {
  const m = mentionLine(plan, d);
  return {
    ...(m.content ? { content: m.content } : {}),
    embeds: [publicPlanEmbed(plan)],
    components: [partRow(plan.run)],
    allowedMentions: { users: m.users },
  };
}

function resultRow(run: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(SIEGE_RESULT + run).setLabel("Report result").setStyle(ButtonStyle.Primary),
  );
}

/** The form behind Report result: the last wave the member's sanctuary held, and who they reinforced. Both may stay empty. */
function resultForm(run: string): ModalBuilder {
  return new ModalBuilder()
    .setCustomId(SIEGE_FORM + run)
    .setTitle("Undead Siege result")
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId(FORM_HELD)
          .setLabel("Last wave your sanctuary held (0-20)")
          .setPlaceholder("20 = all waves. Empty if you were not attacked.")
          .setStyle(TextInputStyle.Short)
          .setMaxLength(2)
          .setRequired(false),
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId(FORM_REINFORCED)
          .setLabel("Who did you reinforce?")
          .setPlaceholder("In-game names, separated by commas. Empty if nobody.")
          .setStyle(TextInputStyle.Paragraph)
          .setMaxLength(300)
          .setRequired(false),
      ),
    );
}

/**
 * Asks the sheet for the next siege every few minutes and, every minute, posts what is due: the invitation, then the
 * plan, and once the waves are through the result card. Returns a stop function.
 */
export function startSiegeBoard(client: Client, d: SiegeDeps): () => void {
  let next: NextSiege | null | undefined;
  let askedAt = 0;
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const now = d.now();
      if (next === undefined || now.getTime() - askedAt >= ASK_MS) {
        const read = readNext(await d.callSheet("siege", "next", {}));
        askedAt = now.getTime();
        if (read === undefined) d.log("Siege: the sheet sent an answer Carlos cannot read.");
        else next = read;
      }
      if (!next) return;
      const due = dueNow(next, d.store.posts(next.run), now);
      if (due === "invite") await postInvite(client, next, d);
      else if (due === "plan") {
        await postPlan(client, next.run, d.channelId, d);
        next = undefined; // ask again: the sheet then offers the following siege
      } else if (due === "result") await postResult(client, next.run, d);
    } catch (e) {
      d.log(`Siege: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      busy = false;
    }
  };
  void tick();
  const timer = setInterval(() => void tick(), TICK_MS);
  return () => clearInterval(timer);
}

async function textChannel(client: Client, id: string) {
  const channel = await client.channels.fetch(id);
  if (!channel?.isSendable()) throw new Error(`cannot post in channel ${id}`);
  return channel;
}

async function postInvite(client: Client, next: NextSiege, d: SiegeDeps): Promise<void> {
  const msg = await announce(client, d.channelId, { content: HERE, embeds: [inviteEmbed(next)], components: [participateRow(next.run)] }, true);
  d.store.invited(next.run, d.channelId, msg.id);
  d.log(`Siege ${next.run}: invitation posted.`);
}

/** Makes the plan in the sheet and posts it; closes the invitation. Returns the plan, or the error text. */
async function makePlan(run: string, d: SiegeDeps): Promise<SiegePlan | string> {
  try {
    const plan = readPlan(await d.callSheet("siege", "plan", { run }));
    if (plan) return plan;
    d.log("Siege plan: the sheet sent an answer Carlos cannot read.");
    return "The Undead Siege sheet sent an answer Carlos cannot read.";
  } catch (e) {
    return e instanceof SheetError ? e.message : "Something went wrong. Please try again.";
  }
}

function mentionLine(plan: SiegePlan, d: SiegeDeps): { content: string; users: string[] } {
  const users = planHelpers(plan)
    .map((h) => d.discordOf(h))
    .filter((id): id is string => !!id);
  const unique = [...new Set(users)];
  return { content: unique.length ? `Your squads are needed: ${unique.map((u) => `<@${u}>`).join(" ")}`.slice(0, 1900) : "", users: unique };
}

async function postPlan(client: Client, run: string, channelId: string, d: SiegeDeps): Promise<void> {
  const plan = await makePlan(run, d);
  if (typeof plan === "string") {
    d.log(`Siege ${run}: no plan (${plan}).`);
    d.store.planned(run, channelId, d.now()); // not again every minute; an officer can still use /lead siege
    return;
  }
  const channel = await textChannel(client, channelId);
  await channel.send(publicPlan(plan, d));
  d.store.planned(run, channelId, d.now());
  await closeInvite(client, plan, d);
  d.log(`Siege ${run}: plan posted (${plan.orders.length} squads).`);
}

async function closeInvite(client: Client, plan: SiegePlan, d: SiegeDeps): Promise<void> {
  const posts = d.store.posts(plan.run);
  if (!posts.inviteMessageId || !posts.channelId) return;
  try {
    const channel = await textChannel(client, posts.channelId);
    const msg = await channel.messages.fetch(posts.inviteMessageId);
    const next: NextSiege = { run: plan.run, start: plan.start, stage: plan.stage, inviteAt: plan.start, planAt: plan.start, signedUp: plan.signedUp };
    await msg.edit({ embeds: [inviteEmbed(next, true)], components: [] });
  } catch (e) {
    d.log(`Siege ${plan.run}: invitation not closed (${String(e)}).`);
  }
}

/** Participate or Stay out: signs the linked member up or off and updates the list on the invitation. */
export async function siegeButton(interaction: ButtonInteraction, d: SiegeDeps): Promise<void> {
  if (interaction.customId.startsWith(SIEGE_LEAVE)) return siegeLeave(interaction, d);
  const run = interaction.customId.slice(SIEGE_BUTTON.length);
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const member = d.memberOf(interaction.user.id);
  if (!member) {
    await interaction.editReply("Carlos does not know who you are in the game yet. Link your account with /iam first, then press Participate again.");
    return;
  }
  let answer;
  try {
    answer = readJoin(await d.callSheet("siege", "join", { run, member }));
  } catch (e) {
    await interaction.editReply(e instanceof SheetError ? e.message : "Something went wrong. Please try again.");
    return;
  }
  if (!answer) {
    await interaction.editReply("The Undead Siege sheet sent an answer Carlos cannot read.");
    return;
  }
  d.log(`Siege ${run}: ${member} ${answer.added ? "signed up" : "pressed Participate again"}.`);
  await interaction.editReply(
    answer.added
      ? `You are in, ${member}. Your spare squads are planned in; check the plan before the start. Plans changed? Press **Stay out**.`
      : `You were already signed up, ${member}.`,
  );
  await showSignedUp(interaction, answer.signedUp);
}

async function showSignedUp(interaction: ButtonInteraction, signedUp: readonly string[]): Promise<void> {
  const embed = interaction.message.embeds[0];
  if (embed) {
    const fields = [{ name: `Signed up (${signedUp.length})`, value: signedUp.join(", ").slice(0, 1000) || "Nobody yet." }];
    await interaction.message.edit({ embeds: [{ ...embed.toJSON(), fields }] }).catch(() => undefined);
  }
}

/** Stay out: takes the linked member off the siege again (until the start). */
async function siegeLeave(interaction: ButtonInteraction, d: SiegeDeps): Promise<void> {
  const run = interaction.customId.slice(SIEGE_LEAVE.length);
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const member = d.memberOf(interaction.user.id);
  if (!member) {
    await interaction.editReply("Carlos does not know who you are in the game yet. Link your account with /iam first.");
    return;
  }
  let answer;
  try {
    answer = readLeave(await d.callSheet("siege", "leave", { run, member }));
  } catch (e) {
    await interaction.editReply(e instanceof SheetError ? e.message : "Something went wrong. Please try again.");
    return;
  }
  if (!answer) {
    await interaction.editReply("The Undead Siege sheet sent an answer Carlos cannot read.");
    return;
  }
  d.log(`Siege ${run}: ${member} ${answer.removed ? "stays out" : "pressed Stay out without being signed up"}.`);
  await interaction.editReply(
    answer.removed ? `You are off the list, ${member}. Press **Participate** if you can make it after all.` : `You were not signed up, ${member}.`,
  );
  await showSignedUp(interaction, answer.signedUp);
}

/** The result card of siege `run` in the announcement channel, once. A sheet that cannot say is not asked every minute. */
async function postResult(client: Client, run: string, d: SiegeDeps): Promise<void> {
  let results: SiegeResults | null | undefined;
  try {
    results = readResults(await d.callSheet("siege", "results", { run }));
  } catch (e) {
    d.log(`Siege ${run}: no result card (${e instanceof Error ? e.message : String(e)}).`);
  }
  d.store.resultAsked(run, d.channelId, d.now()); // an officer can still use /lead siege-results
  if (!results) return;
  await announce(client, d.channelId, { embeds: [resultEmbed(results)], components: [resultRow(results.run)] }, false);
  d.log(`Siege ${run}: result card posted.`);
}

/** Report result: opens the form, for a member Carlos knows. */
export async function siegeResultButton(interaction: ButtonInteraction, d: SiegeDeps): Promise<void> {
  if (!d.memberOf(interaction.user.id)) {
    await interaction.reply({
      content: "Carlos does not know who you are in the game yet. Link your account with /iam first, then press Report result again.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  await interaction.showModal(resultForm(interaction.customId.slice(SIEGE_RESULT.length)));
}

/** The filled-in form: stores the member's report in the sheet and counts it on the card. */
export async function siegeResultForm(interaction: ModalSubmitInteraction, d: SiegeDeps): Promise<void> {
  const run = interaction.customId.slice(SIEGE_FORM.length);
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const member = d.memberOf(interaction.user.id);
  if (!member) {
    await interaction.editReply("Carlos does not know who you are in the game yet. Link your account with /iam first.");
    return;
  }
  const held = readHeld(interaction.fields.getTextInputValue(FORM_HELD));
  const reinforced = interaction.fields.getTextInputValue(FORM_REINFORCED).trim();
  if (held === undefined) {
    await interaction.editReply("The wave must be a whole number from 0 to 20 (20 = all waves). Press **Report result** again.");
    return;
  }
  if (held === null && !reinforced) {
    await interaction.editReply("Nothing to save: give the wave your sanctuary held, who you reinforced, or both.");
    return;
  }
  let answer;
  try {
    answer = readResult(await d.callSheet("siege", "result", { run, member, ...(held === null ? {} : { held }), reinforced }));
  } catch (e) {
    await interaction.editReply(e instanceof SheetError ? e.message : "Something went wrong. Please try again.");
    return;
  }
  if (!answer) {
    await interaction.editReply("The Undead Siege sheet sent an answer Carlos cannot read.");
    return;
  }
  d.log(`Siege ${run}: ${member} reported${held === null ? "" : ` wave ${held}`}${reinforced ? " and who they reinforced" : ""}.`);
  await interaction.editReply({ content: resultReply(answer), allowedMentions: { parse: [] } });
  if (interaction.isFromMessage()) {
    const embed = interaction.message.embeds[0];
    if (embed) await interaction.message.edit({ embeds: [{ ...embed.toJSON(), fields: resultFields(answer.answered) }] }).catch(() => undefined);
  }
}

/** /lead siege-results: posts the result card of the siege that started last in this channel (the reply is deferred, privately). */
export async function siegeResultsNow(interaction: ChatInputCommandInteraction, d: SiegeDeps): Promise<void> {
  let results: SiegeResults | null | undefined;
  try {
    results = readResults(await d.callSheet("siege", "results", {}));
  } catch (e) {
    await interaction.editReply(e instanceof SheetError ? e.message : "Something went wrong. Please try again.");
    return;
  }
  if (!results) {
    await interaction.editReply(results === null ? "No Undead Siege has started yet." : "The Undead Siege sheet sent an answer Carlos cannot read.");
    return;
  }
  const channel = interaction.channel;
  if (!channel?.isSendable()) {
    await interaction.editReply("Carlos cannot post in this channel.");
    return;
  }
  await channel.send({ embeds: [resultEmbed(results)], components: [resultRow(results.run)] });
  d.store.resultAsked(results.run, channel.id, d.now());
  await interaction.editReply(`Result card for the Undead Siege at ${stamp(results.start)} posted here.`);
  d.log(`Siege ${results.run}: result card posted by ${interaction.user.id} (/lead siege-results).`);
}

/** /lead siege: makes the plan now, posts the card without orders in this channel and shows the asker the whole plan privately (the reply is deferred). */
export async function siegeNow(interaction: ChatInputCommandInteraction, d: SiegeDeps): Promise<void> {
  let run = "";
  try {
    const next = readNext(await d.callSheet("siege", "next", {}));
    if (!next) {
      await interaction.editReply(next === null ? "No Undead Siege is planned in the Event Calendar." : "The Undead Siege sheet sent an answer Carlos cannot read.");
      return;
    }
    run = next.run;
  } catch (e) {
    await interaction.editReply(e instanceof SheetError ? e.message : "Something went wrong. Please try again.");
    return;
  }
  const plan = await makePlan(run, d);
  if (typeof plan === "string") {
    await interaction.editReply(plan);
    return;
  }
  const channel = interaction.channel;
  if (!channel?.isSendable()) {
    await interaction.editReply("Carlos cannot post in this channel.");
    return;
  }
  await channel.send(publicPlan(plan, d));
  // the whole plan with every order only for the officer who asked
  await interaction.editReply({
    content: `Plan for the Undead Siege at ${stamp(plan.start)} posted here without orders: ${plan.summary} The whole plan, only for you:`,
    embeds: planEmbeds(plan),
    allowedMentions: { parse: [] },
  });
  d.log(`Siege ${run}: plan posted by ${interaction.user.id} (/lead siege).`);
}

/** Show my part: the linked member's own orders and who reinforces them, only for them. */
export async function siegePartButton(interaction: ButtonInteraction, d: SiegeDeps): Promise<void> {
  const run = interaction.customId.slice(SIEGE_PART.length);
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const member = d.memberOf(interaction.user.id);
  if (!member) {
    await interaction.editReply("Carlos does not know who you are in the game yet. Link your account with /iam first, then press Show my part again.");
    return;
  }
  let answer;
  try {
    answer = readPart(await d.callSheet("siege", "part", { run, member }));
  } catch (e) {
    await interaction.editReply(e instanceof SheetError ? e.message : "Something went wrong. Please try again.");
    return;
  }
  if (!answer) {
    await interaction.editReply("The Undead Siege sheet sent an answer Carlos cannot read.");
    return;
  }
  await interaction.editReply({ content: partText(answer), allowedMentions: { parse: [] } });
}
