/**
 * Waits after a try the sheet did not take without saying when it will (busy, no answer), in minutes: the last
 * one again and again. A try costs the sheet little and the AI nothing, and no picture is given up early.
 */
export const BACKOFF_MINUTES = [1, 2, 5, 10, 20, 30];
/**
 * An upload queued longer than this fails and the member gets the Retry button. Carlos queues such uploads
 * again by himself for some days (requeue.ts).
 */
export const MAX_AGE_MS = 24 * 3600_000;
/** A wait shorter than this is not worth telling the member about. */
export const NOTICE_MS = 60_000;
/** Added to the sheet's own "more in N seconds", so the next try is not a moment too early. */
const SLACK_MS = 5_000;
/**
 * Sends the queued uploads one after the other, oldest first, so a spike of posts reaches the sheet as a steady
 * stream. A try the sheet does not take for a reason that passes (its limit per hour, busy, no answer) keeps the
 * upload at the head of the queue: it goes on later with the picture it stopped at, and the uploads behind it
 * wait too, because the sheet would refuse them the same way. Whoever has to wait a minute or more is told once
 * when their pictures go out. Returns when to run again, or undefined when the queue is empty.
 */
export async function runQueue(d) {
    for (;;) {
        const items = d.store.all();
        const head = items[0];
        if (!head)
            return undefined;
        const now = d.now().getTime();
        if (head.notBefore.getTime() > now) {
            if (head.notBefore.getTime() - now >= NOTICE_MS)
                await tell(d, items, head.notBefore);
            return head.notBefore;
        }
        let sent = head.sent;
        let outcome;
        try {
            outcome = await d.send(head, (n) => {
                sent = n;
                d.store.update(head.key, { sent: n });
            });
        }
        catch (e) {
            d.log(`Upload ${head.key}: ${String(e)}`);
            outcome = { kind: "failed", error: "Something went wrong. Please try again.", setup: true, sent, count: sent };
        }
        const wait = waitFor(head, outcome, d.now());
        if (wait) {
            d.store.update(head.key, { sent, tries: wait.tries, notBefore: wait.until });
            continue;
        }
        d.store.remove(head.key);
        await d.settle({ ...head, sent }, outcome).catch((e) => d.log(`Upload ${head.key} not answered: ${String(e)}`));
    }
}
/**
 * How long the upload waits after this try, or undefined when the try settled it: sent, a failure no waiting
 * fixes (not linked, a broken picture, Carlos's setup), or queued for too long.
 */
export function waitFor(item, outcome, now) {
    if (outcome.kind !== "failed" || outcome.setup)
        return undefined;
    if (now.getTime() - item.queuedAt.getTime() > MAX_AGE_MS)
        return undefined;
    if (outcome.retryAfter)
        return { until: new Date(now.getTime() + outcome.retryAfter * 1000 + SLACK_MS), tries: item.tries };
    const minutes = BACKOFF_MINUTES[Math.min(item.tries, BACKOFF_MINUTES.length - 1)];
    return { until: new Date(now.getTime() + minutes * 60_000), tries: item.tries + 1 };
}
/** Tells everyone in the queue who has not heard this (or heard an earlier time) when their pictures go out. */
async function tell(d, items, until) {
    for (const item of items) {
        if (item.toldUntil && item.toldUntil.getTime() >= until.getTime() - NOTICE_MS)
            continue;
        try {
            const replyId = await d.notice(item, until);
            d.store.update(item.key, { toldUntil: until, ...(replyId ? { replyId } : {}) });
        }
        catch (e) {
            d.log(`Upload ${item.key}: wait not announced: ${String(e)}`);
        }
    }
}
//# sourceMappingURL=queue.js.map