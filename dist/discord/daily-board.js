import { dailyDue, dailyMessage, readDaily } from "../coachman/daily.js";
import { announce } from "./announce.js";
import { watchLog } from "./watch-log.js";
const TICK_MS = 60_000;
const ASK_MS = 15 * 60_000;
/**
 * Asks the Coachman Express for the next stop every quarter hour and, every minute, posts its chat message once it
 * is due (some hours before set-up). The text is fetched again right before posting, so late changes count.
 * Returns a stop function.
 */
export function startDailyBoard(client, d) {
    let next;
    let askedAt = 0;
    const errors = watchLog(d.log, "Daily post");
    let busy = false;
    const ask = async () => {
        try {
            const read = readDaily(await d.callSheet("coachman", "daily", {}));
            if (!read)
                throw new Error("the sheet sent an answer Carlos cannot read");
            errors.ok();
            return read;
        }
        catch (e) {
            // the same problem (no coachman yet, week over) is logged once, not every quarter hour
            errors.failed(e);
            return undefined;
        }
    };
    const tick = async () => {
        if (busy)
            return;
        busy = true;
        try {
            const now = d.now();
            // also without a next stop (no coachman chosen yet): asking every minute would not make the officers faster
            if (now.getTime() - askedAt >= ASK_MS) {
                askedAt = now.getTime();
                next = await ask();
            }
            if (!next || !dailyDue(next, d.store.posted(next.day), now))
                return;
            const fresh = await ask();
            if (!fresh || fresh.day !== next.day) {
                next = fresh;
                return;
            }
            const { users, ...post } = dailyMessage(fresh, fresh.coach ? d.discordOf(fresh.coach) : undefined);
            const msg = await announce(client, d.channelId, { ...post, allowedMentions: { users } }, false);
            d.store.markPosted(fresh.day, d.channelId, msg.id, now);
            d.log(`Daily post for ${fresh.day} (${fresh.coach}${users.length ? ", mentioned" : ""}).`);
        }
        catch (e) {
            d.log(`Daily post: ${e instanceof Error ? e.message : String(e)}`);
        }
        finally {
            busy = false;
        }
    };
    void tick();
    const timer = setInterval(() => void tick(), TICK_MS);
    return () => clearInterval(timer);
}
//# sourceMappingURL=daily-board.js.map