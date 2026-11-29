import { AttachmentBuilder } from "discord.js";
import { postOverlayUploads } from "../overlay/overlay-posts.js";
const TICK_MS = 2 * 60_000;
/**
 * Screenshots sent with the overlay app go straight to the sheet, so the upload channel never sees them. Every two
 * minutes Carlos asks the sheet for new ones and posts each in the upload channel with its pictures; the rank
 * reaction follows on that post once the sheet has read it. Carlos ignores its own posts, so nothing is sent to the
 * sheet twice. Returns a stop function.
 */
export function startOverlayWatch(client, d) {
    let busy = false;
    let lastError = "";
    const post = async (text, pictures) => {
        const channel = await client.channels.fetch(d.channelId);
        if (!channel?.isSendable())
            throw new Error(`Carlos cannot post in the upload channel ${d.channelId}.`);
        const files = pictures.map((p, i) => new AttachmentBuilder(Buffer.from(p), { name: `overlay-${i + 1}.jpg` }));
        const message = await channel.send({ content: text, files, allowedMentions: { parse: [] } });
        return { channelId: message.channelId, messageId: message.id };
    };
    const tick = async () => {
        if (busy)
            return;
        busy = true;
        try {
            const n = await postOverlayUploads({ ...d, post });
            if (n)
                d.log(`Posted ${n} overlay upload${n === 1 ? "" : "s"} in the upload channel.`);
            lastError = "";
        }
        catch (e) {
            const text = String(e);
            if (text !== lastError)
                d.log(`Overlay uploads not posted: ${text}`);
            lastError = text;
        }
        finally {
            busy = false;
        }
    };
    void tick();
    const timer = setInterval(() => void tick(), TICK_MS);
    return () => clearInterval(timer);
}
//# sourceMappingURL=overlay-watch.js.map