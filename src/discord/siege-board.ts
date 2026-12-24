import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  type ButtonInteraction,
  type Client,
  type ModalSubmitInteraction,
} from "discord.js";
import type { CallSheet } from "../exports/exports.js";
import { helpEmbed, helpUrl, isOpen, readHelp, type SiegeHelp } from "../siege/siege.js";
import type { SiegeStore } from "../storage/siege-store.js";
import { announce, HERE } from "./announce.js";

export interface SiegeDeps {
  readonly callSheet: CallSheet;
  readonly store: SiegeStore;
  /** The announcement channel. */
  readonly channelId: string;
  /** The web-app's address. */
  readonly origin: string;
  readonly now: () => Date;
  readonly log: (line: string) => void;
}

const TICK_MS = 60_000;
const ASK_MS = 5 * 60_000;

/**
 * Asks the web-app for the next siege every few minutes and posts the link to the help list once, when the list opens.
 * Nobody is called when everyone holds alone. Returns a stop function.
 */
export function startSiegeBoard(client: Client, d: SiegeDeps): () => void {
  let next: SiegeHelp | null | undefined;
  let askedAt = 0;
  let busy = false;
  const ask = async (now: Date) => {
    const read = readHelp(await d.callSheet("siege", "help", {}));
    askedAt = now.getTime();
    if (read === undefined) d.log("Siege: the web-app sent an answer Carlos cannot read.");
    else next = read;
  };
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const now = d.now();
      if (next === undefined || now.getTime() - askedAt >= ASK_MS) await ask(now);
      if (!next || !isOpen(next, now) || d.store.posted(next.run)) return;
      await ask(now); // counted now, not up to five minutes ago
      if (!next || !isOpen(next, now) || d.store.posted(next.run)) return;
      if (next.members === 0) {
        d.store.keep(next.run, d.channelId, null, now);
        d.log(`Siege ${next.run}: everyone holds alone, no post.`);
        return;
      }
      const open = new ButtonBuilder().setLabel("Open the list").setStyle(ButtonStyle.Link).setURL(helpUrl(d.origin));
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(open);
      const msg = await announce(client, d.channelId, { content: HERE, embeds: [helpEmbed(next)], components: [row] }, true);
      d.store.keep(next.run, d.channelId, msg.id, now);
      d.log(`Siege ${next.run}: link to the help list posted.`);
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

/** A button or form of a post from before the help list: says where it went. */
export async function oldSiegeButton(interaction: ButtonInteraction | ModalSubmitInteraction, d: SiegeDeps): Promise<void> {
  await interaction.reply({
    content: `Nobody signs up for the Undead Siege any more. While it runs, the website shows who needs a squad: ${helpUrl(d.origin)}`,
    flags: MessageFlags.Ephemeral,
  });
}
