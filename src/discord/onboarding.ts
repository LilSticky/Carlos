import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  LabelBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type GuildMember,
} from "discord.js";
import { welcomeBackText, welcomeText } from "./texts.js";

/**
 * Onboarding: whoever joins the server becomes a Guest and gets a welcome post with two buttons. "I'm in the alliance"
 * lets them pick their name on the member list, as /iam does; an R4 or R5 confirms it (link-requests.ts), and with that
 * they get their role. "Just visiting" leaves them a Guest. The buttons carry the newcomer's ID, so the post loses them
 * once that newcomer picked a name.
 */
export const ONBOARD_LINK = "onboard-link:";
export const ONBOARD_GUEST = "onboard-guest:";
/** Opens the form to type a name; also under Carlos's guesses. */
export const ONBOARD_TYPE = "onboard-type";
export const ONBOARD_FORM = "onboard-form";
export const ONBOARD_NAME = "name";

export function welcomeMessage(discordId: string) {
  return {
    content: welcomeText(discordId),
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(ONBOARD_LINK + discordId).setLabel("I'm in the alliance").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId(ONBOARD_GUEST + discordId).setLabel("Just visiting").setStyle(ButtonStyle.Secondary),
      ),
    ],
    allowedMentions: { users: [discordId] },
  };
}

export function typeNameButton(): ButtonBuilder {
  return new ButtonBuilder().setCustomId(ONBOARD_TYPE).setLabel("Type my name").setStyle(ButtonStyle.Secondary);
}

export function nameForm(): ModalBuilder {
  return new ModalBuilder()
    .setCustomId(ONBOARD_FORM)
    .setTitle("Who are you in the game?")
    .addLabelComponents(
      new LabelBuilder()
        .setLabel("Your in-game name")
        .setDescription("Exactly as the game shows it")
        .setTextInputComponent(
          new TextInputBuilder().setCustomId(ONBOARD_NAME).setStyle(TextInputStyle.Short).setMinLength(1).setMaxLength(50).setRequired(true),
        ),
    );
}

export interface OnboardingDeps {
  /** WELCOME_CHANNEL_ID; without it the channel where Discord announces new members. */
  readonly channelId?: string | undefined;
  /** Gives the newcomer their role: Guest, or that of their rank when they are linked already. */
  readonly giveRole: (discordId: string) => Promise<string | undefined>;
  readonly memberOf: (discordId: string) => string | undefined;
  readonly log: (line: string) => void;
}

/** Someone joined the server. */
export async function welcome(m: GuildMember, d: OnboardingDeps): Promise<void> {
  if (m.user.bot) return;
  const role = await d.giveRole(m.id);
  const channelId = d.channelId ?? m.guild.systemChannelId;
  const channel = channelId ? await m.client.channels.fetch(channelId).catch(() => null) : null;
  if (!channel?.isSendable()) {
    d.log("Welcome: no channel to post in. Set WELCOME_CHANNEL_ID to one Carlos may write in.");
    return;
  }
  const member = d.memberOf(m.id);
  await channel.send(member ? { content: welcomeBackText(m.id, member, role), allowedMentions: { users: [m.id] } } : welcomeMessage(m.id));
  d.log(`Welcome posted for ${m.user.username} (${m.id})${member ? `, already linked as ${member}` : ""}.`);
}

/** Takes the buttons off the welcome post once its newcomer is done; someone else's press leaves it alone. */
export async function closeWelcome(interaction: ButtonInteraction): Promise<void> {
  if (interaction.customId.split(":")[1] !== interaction.user.id) return;
  await interaction.message.edit({ components: [] }).catch(() => undefined);
}
