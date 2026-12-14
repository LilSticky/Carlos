import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, type ButtonInteraction, type Client } from "discord.js";
import type { CallSheet } from "../exports/exports.js";
import { SheetError } from "../sheet/sheet.js";
import {
  cardEmbed,
  countsKey,
  dueNow,
  ELIXIR_TEAM_A,
  ELIXIR_TEAM_B,
  ELIXIR_WITHDRAW,
  parseButton,
  readCard,
  readWish,
  wishReply,
  type SignupCard,
} from "../elixir/elixir.js";
import type { ElixirStore } from "../storage/elixir-store.js";
import { announce, HERE } from "./announce.js";

export interface ElixirDeps {
  readonly callSheet: CallSheet;
  readonly store: ElixirStore;
  /** The announcement channel: the invitation. */
  readonly channelId: string;
  /** The member a Discord account is linked to. */
  readonly memberOf: (discordId: string) => string | undefined;
  readonly now: () => Date;
  readonly log: (line: string) => void;
}

/** The web-app is asked every 5 minutes: the counts on the card follow the website's sign-ups too. */
const TICK_MS = 5 * 60_000;

function teamRow(week: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(ELIXIR_TEAM_A + week).setLabel("Team A").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(ELIXIR_TEAM_B + week).setLabel("Team B").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(ELIXIR_WITHDRAW + week).setLabel("Withdraw").setStyle(ButtonStyle.Secondary),
  );
}

/** Posts the week's sign-up card once the sign-up is open, keeps its counts current and closes it. Returns a stop function. */
export function startElixirBoard(client: Client, d: ElixirDeps): () => void {
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const c = readCard(await d.callSheet("elixir", "next", {}));
      if (!c) {
        d.log("Elixir Scramble: the web-app sent an answer Carlos cannot read.");
        return;
      }
      const due = dueNow(c, d.store.posts(c.week));
      if (due === "invite") await postCard(client, c, d);
      else if (due === "close") await editCard(client, c, d, true);
      else if (due === "counts") await editCard(client, c, d, false);
    } catch (e) {
      d.log(`Elixir Scramble: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      busy = false;
    }
  };
  void tick();
  const timer = setInterval(() => void tick(), TICK_MS);
  return () => clearInterval(timer);
}

async function postCard(client: Client, c: SignupCard, d: ElixirDeps): Promise<void> {
  const msg = await announce(client, d.channelId, { content: HERE, embeds: [cardEmbed(c)], components: [teamRow(c.week)] }, true);
  d.store.posted(c.week, d.channelId, msg.id, countsKey(c));
  d.log(`Elixir Scramble ${c.week}: sign-up card posted.`);
}

async function editCard(client: Client, c: SignupCard, d: ElixirDeps, close: boolean): Promise<void> {
  const posts = d.store.posts(c.week);
  if (!posts.messageId || !posts.channelId) return;
  try {
    const channel = await client.channels.fetch(posts.channelId);
    if (!channel?.isSendable()) throw new Error(`cannot post in channel ${posts.channelId}`);
    const msg = await channel.messages.fetch(posts.messageId);
    await msg.edit(close ? { embeds: [cardEmbed(c, true)], components: [] } : { embeds: [cardEmbed(c)] });
  } catch (e) {
    d.log(`Elixir Scramble ${c.week}: card not ${close ? "closed" : "updated"} (${String(e)}).`);
  }
  // marked either way: a deleted card must not be retried every few minutes
  if (close) {
    d.store.closed(c.week, d.now());
    d.log(`Elixir Scramble ${c.week}: sign-up card closed.`);
  } else d.store.shown(c.week, countsKey(c));
}

/** Team A, Team B or Withdraw: passes the linked member's wish on to the web-app and updates the counts on the card. */
export async function elixirButton(interaction: ButtonInteraction, d: ElixirDeps): Promise<void> {
  const pressed = parseButton(interaction.customId);
  if (!pressed) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const member = d.memberOf(interaction.user.id);
  if (!member) {
    await interaction.editReply("Carlos does not know who you are in the game yet. Link your account with /iam first, then press the button again.");
    return;
  }
  const current = readCard(await d.callSheet("elixir", "next", {}).catch(() => undefined));
  if (current && current.week !== pressed.week) {
    await interaction.editReply("This card is from an earlier week. Use the newest Elixir Scramble card or the website.");
    return;
  }
  let answer;
  try {
    answer = readWish(await d.callSheet("elixir", "wish", { member, team: pressed.team }));
  } catch (e) {
    await interaction.editReply(e instanceof SheetError ? e.message : "Something went wrong. Please try again.");
    return;
  }
  if (!answer) {
    await interaction.editReply("The website sent an answer Carlos cannot read.");
    return;
  }
  d.log(`Elixir Scramble ${answer.week}: ${answer.member} ${answer.wish ? `asked for Team ${answer.wish}` : "withdrew"}.`);
  await interaction.editReply(wishReply(answer));
  await interaction.message.edit({ embeds: [cardEmbed(answer)] }).catch(() => undefined);
  d.store.shown(answer.week, countsKey(answer));
}
