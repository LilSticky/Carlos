import { ActionRowBuilder, ButtonBuilder, ButtonStyle, type Client, type Message } from "discord.js";
import type { RankStore } from "../storage/rank-store.js";
import type { QueuedUpload, UploadQueueStore } from "../storage/upload-queue-store.js";
import { runQueue, type QueueOutcome } from "../uploads/queue.js";
import { sendUpload, uploadIdOf, type Attachment, type UploadDeps } from "../uploads/upload.js";
import { canRetryUpload, queuedText, uploadText } from "./texts.js";

export interface UploadQueueDeps {
  readonly upload: UploadDeps;
  readonly store: UploadQueueStore;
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

  void run();
  const timer = setInterval(() => void run(), TICK_MS);
  return {
    add(post, key, replyId) {
      d.store.add({ key, channelId: post.channelId, messageId: post.id, ...(replyId ? { replyId } : {}), queuedAt: d.now() });
      void run();
    },
    stop: () => clearInterval(timer),
  };
}
