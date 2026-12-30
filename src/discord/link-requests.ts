import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, type ButtonInteraction, type Client } from "discord.js";
import type { IamOutcome } from "../members/iam.js";
import type { LinkRequestStore } from "../storage/link-request-store.js";
import { approvedText, declinedText, iamText, linkRequestText, requestDoneText, requestStaleText } from "./texts.js";

/**
 * Link requests: a newcomer who picks their name stays a Guest until an R4 or R5 confirms it. The request is a card
 * with Approve and Decline in the officers' channel; whoever may use /lead may press them.
 */
export const LINK_APPROVE = "link-approve:";
export const LINK_DECLINE = "link-decline:";

export interface LinkRequestDeps {
  readonly store: LinkRequestStore;
  /** Where the cards go: a channel only officers read. */
  readonly channelId: string;
  /** Where a newcomer hears the answer when they take no direct messages. */
  readonly answerChannelId: () => Promise<string | undefined>;
  readonly isOfficer: (discordId: string) => Promise<boolean>;
  /** Links the account to the name, as /iam does without the need for approval. */
  readonly link: (discordId: string, member: string) => Promise<IamOutcome>;
  readonly giveRole: (discordId: string) => Promise<string | undefined>;
  readonly now: () => Date;
  readonly log: (line: string) => void;
}

const NO_PINGS = { parse: [] as never[] };

/** Posts the card for a picked name. False when it could not be posted; a name asked for already is not asked again. */
export async function requestLink(client: Client, discordId: string, member: string, d: LinkRequestDeps): Promise<boolean> {
  const open = d.store.of(discordId);
  if (open?.member === member) return true;
  try {
    const channel = await client.channels.fetch(d.channelId);
    if (!channel?.isSendable()) throw new Error(`Carlos may not post in the channel ${d.channelId}`);
    const card = await channel.send({
      content: linkRequestText(discordId, member),
      components: [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId(LINK_APPROVE + discordId).setLabel("Approve").setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId(LINK_DECLINE + discordId).setLabel("Decline").setStyle(ButtonStyle.Danger),
        ),
      ],
      allowedMentions: NO_PINGS,
    });
    // someone who picks another name takes the first request back
    if (open) await closeCard(client, open.channelId, open.messageId, requestStaleText(discordId, open.member));
    d.store.save({ discordId, member, channelId: d.channelId, messageId: card.id }, d.now());
    d.log(`${discordId} asks to be linked as ${member}.`);
    return true;
  } catch (e) {
    d.log(`Link request of ${discordId} for ${member} not posted: ${e instanceof Error ? e.message : String(e)}`);
    return false;
  }
}

/** Approve or Decline under a card. */
export async function linkRequestButton(interaction: ButtonInteraction, d: LinkRequestDeps): Promise<void> {
  if (!(await d.isOfficer(interaction.user.id).catch(() => false))) {
    await interaction.reply({ content: "Only R4 and R5 can do that. If you are one, tell Carlos who you are with **/iam** first.", flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.deferUpdate();
  const approve = interaction.customId.startsWith(LINK_APPROVE);
  const discordId = interaction.customId.slice((approve ? LINK_APPROVE : LINK_DECLINE).length);
  const request = d.store.of(discordId);
  // only the newest card of an account counts: it names the member the officer reads on it
  if (!request || request.messageId !== interaction.message.id) {
    await interaction.editReply({ components: [] });
    return;
  }
  if (!approve) {
    d.store.remove(discordId);
    d.log(`${discordId} as ${request.member}: declined by ${interaction.user.id}.`);
    await interaction.editReply({ content: requestDoneText(discordId, request.member, interaction.user.id, false), components: [], allowedMentions: NO_PINGS });
    await tell(interaction.client, discordId, declinedText(discordId, request.member), d);
    return;
  }
  const outcome = await d.link(discordId, request.member);
  if (outcome.kind === "failed") {
    // the website did not answer: the card stays, so the officer can press again
    await interaction.followUp({ content: outcome.error, flags: MessageFlags.Ephemeral });
    return;
  }
  d.store.remove(discordId);
  if (outcome.kind !== "linked" && outcome.kind !== "unchanged") {
    await interaction.editReply({ content: `<@${discordId}>: ${iamText(outcome, "")}`, components: [], allowedMentions: NO_PINGS });
    return;
  }
  const role = await d.giveRole(discordId);
  d.log(`${discordId} is ${outcome.member} (approved by ${interaction.user.id}).`);
  await interaction.editReply({ content: requestDoneText(discordId, outcome.member, interaction.user.id, true, role), components: [], allowedMentions: NO_PINGS });
  await tell(interaction.client, discordId, approvedText(discordId, outcome.member, role), d);
}

/** Closes the card of an account that was linked another way (/lead link). */
export async function settleRequest(client: Client, discordId: string, by: string, member: string, d: LinkRequestDeps): Promise<void> {
  const open = d.store.of(discordId);
  if (!open) return;
  d.store.remove(discordId);
  await closeCard(client, open.channelId, open.messageId, requestDoneText(discordId, member, by, true));
}

async function closeCard(client: Client, channelId: string, messageId: string, content: string): Promise<void> {
  try {
    const channel = await client.channels.fetch(channelId);
    if (channel?.isTextBased()) await (await channel.messages.fetch(messageId)).edit({ content, components: [], allowedMentions: NO_PINGS });
  } catch {
    // the card was deleted; an old card changes nothing when pressed
  }
}

/** The answer as a direct message; in the welcome channel for someone who takes none. */
async function tell(client: Client, discordId: string, content: string, d: LinkRequestDeps): Promise<void> {
  try {
    await (await client.users.fetch(discordId)).send({ content });
  } catch {
    try {
      const id = await d.answerChannelId();
      const channel = id ? await client.channels.fetch(id) : null;
      if (channel?.isSendable()) await channel.send({ content, allowedMentions: { users: [discordId] } });
    } catch (e) {
      d.log(`${discordId} not told about their link: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
