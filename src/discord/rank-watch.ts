import type { Client } from "discord.js";
import type { IntelRank, Sheet } from "../sheet/sheet.js";
import type { RankStore, RankWait } from "../storage/rank-store.js";
import { rankReactions, showRanks } from "../uploads/rank.js";

export interface RankWatchDeps {
  readonly sheet: Pick<Sheet, "uploadRanks">;
  readonly store: RankStore;
  readonly now: () => Date;
  readonly log: (line: string) => void;
}

const TICK_MS = 5 * 60_000;

/**
 * Once the sheet has read an upload from the upload channel, reacts on its post with the rank of the intel it
 * earned (N 1★ .. UR 6★): the rarity's custom emoji, then one star emoji per star (the server has six copies),
 * each with a plain fallback while the custom emoji is missing. The
 * sheet reads on a timer, so Carlos asks every five minutes. Returns a stop function.
 */
export function startRankWatch(client: Client, d: RankWatchDeps): () => void {
  let busy = false;
  let lastError = "";
  const react = async (w: RankWait, rank: IntelRank): Promise<boolean> => {
    const channel = await client.channels.fetch(w.channelId).catch(() => null);
    if (!channel?.isTextBased()) return false;
    const post = await channel.messages.fetch(w.messageId).catch(() => null);
    if (!post) return false;
    const guild = post.guild;
    if (guild && !guild.emojis.cache.size) await guild.emojis.fetch().catch(() => undefined);
    // in order, so the rarity always stands before the stars
    for (const emoji of rankReactions(rank, [...(guild?.emojis.cache.values() ?? [])].flatMap((e) => (e.name ? [{ name: e.name, id: e.id }] : [])))) await post.react(emoji);
    return true;
  };
  const tick = async () => {
    if (busy || !d.store.waiting().length) return;
    busy = true;
    try {
      await showRanks({ sheet: d.sheet, store: d.store, react, now: d.now });
      lastError = "";
    } catch (e) {
      const text = String(e);
      if (text !== lastError) d.log(`Upload ranks not shown: ${text}`);
      lastError = text;
    } finally {
      busy = false;
    }
  };
  void tick();
  const timer = setInterval(() => void tick(), TICK_MS);
  return () => clearInterval(timer);
}
