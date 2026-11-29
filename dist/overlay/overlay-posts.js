/** Posts per round, so a long queue of overlay uploads goes out over a few rounds instead of all at once. */
export const OVERLAY_POSTS_PER_ROUND = 5;
/** Posted IDs are kept this long; the sheet lists overlay uploads of the last two days only. */
const KEEP_MS = 4 * 86_400_000;
/** The line above the pictures: who sent how many with the overlay. A linked member is named, never pinged. */
export function overlayPostText(u, discordId) {
    const who = discordId ? `<@${discordId}>` : `**${u.member}**`;
    const what = u.count === 1 ? "a screenshot" : `${u.count} screenshots`;
    return `📷 ${who} sent ${what} with the overlay.`;
}
/**
 * One round: every overlay upload the sheet lists since Carlos started watching that Carlos has not posted yet
 * goes into the upload channel with its pictures, oldest first, at most OVERLAY_POSTS_PER_ROUND. Returns how many
 * were posted. A failure ends the round; that upload is tried again next round.
 */
export async function postOverlayUploads(d) {
    const now = d.now();
    d.store.prune(new Date(now.getTime() - KEEP_MS));
    const todo = (await d.sheet.overlayUploads(d.store.since(now))).filter((u) => !d.store.posted(u.uploadId));
    let posted = 0;
    for (const u of todo.slice(0, OVERLAY_POSTS_PER_ROUND)) {
        const pictures = [];
        for (let i = 0; i < u.count; i++)
            pictures.push(await d.sheet.overlayPicture(u.uploadId, i));
        const at = await d.post(overlayPostText(u, d.discordOf(u.member)), pictures);
        d.store.add(u.uploadId, at.messageId, d.now());
        d.ranks?.add({ uploadId: u.uploadId, channelId: at.channelId, messageId: at.messageId, sentAt: d.now() });
        posted++;
    }
    return posted;
}
//# sourceMappingURL=overlay-posts.js.map