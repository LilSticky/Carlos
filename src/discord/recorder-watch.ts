import { AttachmentBuilder, type Client } from "discord.js";
import { postRecorderUploads, type RecorderPostDeps } from "../recorder/recorder-posts.js";
import { watchLog } from "./watch-log.js";

export interface RecorderWatchDeps extends Omit<RecorderPostDeps, "post"> {
  /** The upload channel (UPLOAD_CHANNEL_ID): recorder uploads show up there like the members' own posts. */
  readonly channelId: string;
  readonly log: (line: string) => void;
}

const TICK_MS = 2 * 60_000;

/**
 * Screenshots sent with LAP Recorder go straight to the sheet, so the upload channel never sees them. Every two
 * minutes Carlos asks the sheet for new ones and posts each in the upload channel with its pictures; the rank
 * reaction follows on that post once the sheet has read it. Carlos ignores its own posts, so nothing is sent to the
 * sheet twice. Returns a stop function.
 */
export function startRecorderWatch(client: Client, d: RecorderWatchDeps): () => void {
  let busy = false;
  const errors = watchLog(d.log, "Recorder uploads not posted");
  const post: RecorderPostDeps["post"] = async (text, pictures, users) => {
    const channel = await client.channels.fetch(d.channelId);
    if (!channel?.isSendable()) throw new Error(`Carlos cannot post in the upload channel ${d.channelId}.`);
    const files = pictures.map((p, i) => new AttachmentBuilder(Buffer.from(p), { name: `recorder-${i + 1}.jpg` }));
    const message = await channel.send({ content: text, files, allowedMentions: { parse: [] } });
    // A mention sent without a ping carries no account with it, so Discord may show it as "@unknown-user". Editing it
    // in with the account allowed resolves the name; an edit never pings. If the edit fails, the bold name stands.
    if (users.length) await message.edit({ content: text, allowedMentions: { users: [...users] } }).catch(() => undefined);
    return { channelId: message.channelId, messageId: message.id };
  };
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const n = await postRecorderUploads({ ...d, post });
      if (n) d.log(`Posted ${n} recorder upload${n === 1 ? "" : "s"} in the upload channel.`);
      errors.ok();
    } catch (e) {
      errors.failed(e);
    } finally {
      busy = false;
    }
  };
  void tick();
  const timer = setInterval(() => void tick(), TICK_MS);
  return () => clearInterval(timer);
}
