import { rankReactions, showRanks } from "../uploads/rank.js";
import { watchLog } from "./watch-log.js";
const TICK_MS = 5 * 60_000;
/**
 * Once the sheet has read an upload from the upload channel, reacts on its post with the rank of the intel it
 * earned (N 1★ .. UR 6★): the rarity's custom emoji, then one star emoji per star (the server has six copies),
 * each with a plain fallback while the custom emoji is missing. The
 * sheet reads on a timer, so Carlos asks every five minutes. Returns a stop function.
 */
export function startRankWatch(client, d) {
    let busy = false;
    const errors = watchLog(d.log, "Upload ranks not shown");
    const react = async (w, rank) => {
        const channel = await client.channels.fetch(w.channelId).catch(() => null);
        if (!channel?.isTextBased())
            return false;
        const post = await channel.messages.fetch(w.messageId).catch(() => null);
        if (!post)
            return false;
        const guild = post.guild;
        if (guild && !guild.emojis.cache.size)
            await guild.emojis.fetch().catch(() => undefined);
        // in order, so the rarity always stands before the stars
        for (const emoji of rankReactions(rank, [...(guild?.emojis.cache.values() ?? [])].flatMap((e) => (e.name ? [{ name: e.name, id: e.id }] : []))))
            await post.react(emoji);
        return true;
    };
    const tick = async () => {
        if (busy || !d.store.waiting().length)
            return;
        busy = true;
        try {
            await showRanks({ sheet: d.sheet, store: d.store, react, now: d.now });
            errors.ok();
        }
        catch (e) {
            errors.failed(e);
        }
        finally {
            busy = false;
        }
    };
    void tick();
    const timer = setInterval(() => void tick(), TICK_MS);
    return () => clearInterval(timer);
}
//# sourceMappingURL=rank-watch.js.map