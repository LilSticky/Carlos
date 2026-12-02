import { ActionRowBuilder, ButtonBuilder, ButtonStyle, SnowflakeUtil, type Client, type Message } from "discord.js";
import { REQUEUE_DAYS, retryTargets, type SeenReply } from "../uploads/requeue.js";
import type { RankStore } from "../storage/rank-store.js";
import type { QueuedUpload, UploadQueueStore } from "../storage/upload-queue-store.js";
import { runQueue, type QueueOutcome } from "../uploads/queue.js";
import { sendUpload, uploadIdOf, type Attachment, type UploadDeps } from "../uploads/upload.js";
import { canRetryUpload, queuedText, uploadText } from "./texts.js";

export interface UploadQueueDeps {
  readonly upload: UploadDeps;
  readonly store: UploadQueueStore;
  /** The upload channel: searched on start for failed uploads nobody tried again. */
  readonly channelId: string;
  /** Where a sent upload waits for its rank reaction. */
  readonly ranks?: Pick<RankStore, "add">;
  readonly now: () => Date;
  readonly log: (line: string) => void;
}

export interface UploadQueue {
  /**
   * Queues the screenshots of a post. `key` makes the upload ID: the post's own ID the first time, the button
   * press's ID on a retry, so a retry never adds its pictures to a half-sent first try. `replyId`: Carlos's
   * reply under the post, when there is one already.
   */
  add(post: Message, key: string, replyId?: string): void;
  stop(): void;
}

export const RETRY_UPLOAD = "upload-retry:";
const NO_PINGS = { parse: [] as never[] };
const TICK_MS = 30_000;
/** Pages of 100 messages the search for failed uploads reads at most. */
const REQUEUE_PAGES = 10;
/** The search runs on start and then this often, so a failed upload gets new tries without anyone pressing Retry. */
const REQUEUE_MS = 6 * 3600_000;
const POST_GONE = "The screenshots' post is gone. Post them again.";
const NO_SCREENSHOT = "None of these files is a screenshot. Nothing was sent.";

/** The Retry button under a failed upload's reply (the post's ID rides in the button). */
export function retryRow(messageId: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(RETRY_UPLOAD + messageId).setLabel("Retry").setStyle(ButtonStyle.Primary),
  );
}

export function attachmentsOf(message: Message): Attachment[] {
  return [...message.attachments.values()].map((a) => ({ url: a.url, name: a.name, contentType: a.contentType, size: a.size }));
}

/** The custom IDs of the buttons under a message. */
function buttonIdsOf(message: Message): string[] {
  const ids: string[] = [];
  for (const row of message.components) {
    if (!("components" in row)) continue;
    for (const c of row.components) if ("customId" in c && typeof c.customId === "string") ids.push(c.customId);
  }
  return ids;
}

/**
 * The buffer between the upload channel and the sheet (uploads/queue.ts): posts wait here with ⏳ and go to the
 * sheet one after the other. When the sheet takes no more for now, the members in line are told once when their
 * pictures go out, and that reply turns into the usual answer when they did. The queue lives in the database, so
 * a restart goes on where Carlos stopped. Starts at once with what is still queued.
 */
export function startUploadQueue(client: Client, d: UploadQueueDeps): UploadQueue {
  let busy = false;
  let again = false;

  const messages = async (item: QueuedUpload) => {
    const channel = await client.channels.fetch(item.channelId).catch(() => null);
    if (!channel?.isTextBased()) return { post: null, reply: null };
    const post = await channel.messages.fetch(item.messageId).catch(() => null);
    const reply = item.replyId ? await channel.messages.fetch(item.replyId).catch(() => null) : null;
    return { post, reply };
  };

  const send = async (item: QueuedUpload, onSent: (sent: number) => void): Promise<QueueOutcome> => {
    const { post } = await messages(item);
    if (!post) return { kind: "gone" };
    return sendUpload({ authorId: post.author.id, messageId: item.key, attachments: attachmentsOf(post) }, d.upload, { from: item.sent, onSent });
  };

  const settle = async (item: QueuedUpload, outcome: QueueOutcome): Promise<void> => {
    const { post, reply } = await messages(item);
    if (!post || outcome.kind === "gone") {
      await reply?.edit({ content: POST_GONE, components: [] });
      return;
    }
    const me = client.user?.id ?? "";
    await post.reactions.cache.get("⏳")?.users.remove(me).catch(() => undefined);
    if (outcome.kind === "failed" && outcome.setup) d.log(`Upload ${item.key}: ${outcome.error}`);
    const sent = outcome.kind === "sent";
    const retry = canRetryUpload(outcome);
    const text = uploadText(outcome, retry);
    if (!text) {
      await reply?.edit({ content: NO_SCREENSHOT, components: [] });
      return;
    }
    if (sent) {
      d.ranks?.add({ uploadId: uploadIdOf(item.key), channelId: item.channelId, messageId: item.messageId, sentAt: d.now() });
      await post.reactions.cache.get("❌")?.users.remove(me).catch(() => undefined);
    }
    await post.react(sent ? "✅" : "❌").catch(() => undefined);
    const components = retry ? [retryRow(post.id)] : [];
    if (reply) await reply.edit({ content: text, components, allowedMentions: NO_PINGS });
    else await post.reply({ content: text, components, allowedMentions: { repliedUser: !sent } });
  };

  const notice = async (item: QueuedUpload, until: Date): Promise<string | undefined> => {
    const { post, reply } = await messages(item);
    if (!post) return undefined;
    const content = queuedText(until);
    if (reply) {
      await reply.edit({ content, components: [], allowedMentions: NO_PINGS });
      return reply.id;
    }
    return (await post.reply({ content, allowedMentions: { repliedUser: false } })).id;
  };

  const run = async (): Promise<void> => {
    if (busy) {
      again = true; // something was queued meanwhile: look once more when this round ends
      return;
    }
    busy = true;
    try {
      do {
        again = false;
        await runQueue({ store: d.store, send, settle, notice, now: d.now, log: d.log });
      } while (again);
    } catch (e) {
      d.log(`Upload queue stopped for now: ${String(e)}`);
    } finally {
      busy = false;
    }
  };

  const add = (post: Message, key: string, replyId?: string): void => {
    d.store.add({ key, channelId: post.channelId, messageId: post.id, ...(replyId ? { replyId } : {}), queuedAt: d.now() });
    void run();
  };

  /**
   * Uploads that failed before and nobody tried again (Carlos's replies that still carry the Retry button, see
   * uploads/requeue.ts) are queued again as if their sender had pressed Retry. Who is still not linked is left
   * alone: no retry fixes that.
   */
  const requeueFailed = async (): Promise<void> => {
    const channel = await client.channels.fetch(d.channelId).catch(() => null);
    if (!channel?.isTextBased()) return;
    const since = new Date(d.now().getTime() - REQUEUE_DAYS * 86_400_000);
    const seen: SeenReply[] = [];
    let before: string | undefined;
    for (let page = 0; page < REQUEUE_PAGES; page++) {
      const batch = [...(await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) })).values()];
      const oldest = batch.reduce<Message | undefined>((o, m) => (!o || m.createdTimestamp < o.createdTimestamp ? m : o), undefined);
      if (!oldest) break;
      for (const m of batch) {
        if (m.author.id === client.user?.id) seen.push({ id: m.id, createdAt: m.createdAt, buttonIds: buttonIdsOf(m) });
      }
      if (oldest.createdTimestamp < since.getTime()) break;
      before = oldest.id;
    }
    let queued = 0;
    for (const target of retryTargets(seen, RETRY_UPLOAD, since)) {
      const post = await channel.messages.fetch(target.postId).catch(() => null);
      const reply = await channel.messages.fetch(target.replyId).catch(() => null);
      if (!post || !reply || !d.upload.memberOf(post.author.id)) continue;
      await reply.edit({ content: queuedText(), components: [], allowedMentions: NO_PINGS });
      await post.react("⏳").catch(() => undefined);
      // a new upload ID, like a Retry press: never added to a half-sent first try
      add(post, SnowflakeUtil.generate().toString(), reply.id);
      queued++;
    }
    if (queued) d.log(`Upload queue: ${queued} failed upload${queued === 1 ? "" : "s"} from the upload channel queued again.`);
  };

  const requeue = () => void requeueFailed().catch((e: unknown) => d.log(`Upload queue: failed uploads not queued again: ${String(e)}`));
  void run();
  requeue();
  const timers = [setInterval(() => void run(), TICK_MS), setInterval(requeue, REQUEUE_MS)];
  return { add, stop: () => timers.forEach((t) => clearInterval(t)) };
}
