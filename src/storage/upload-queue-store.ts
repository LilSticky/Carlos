import type { DatabaseSync } from "node:sqlite";

/** A post in the upload channel whose pictures still have to go to the sheet. */
export interface QueuedUpload {
  /** Makes the upload ID: the post's ID, or the ID of the Retry press that queued it again. */
  readonly key: string;
  readonly channelId: string;
  /** The post with the screenshots. */
  readonly messageId: string;
  /** Carlos's reply under the post, once there is one: it is edited instead of answering twice. */
  readonly replyId?: string;
  /** Pictures the sheet already took. */
  readonly sent: number;
  /** Tries the sheet did not take without saying when it will. */
  readonly tries: number;
  /** Not sent before this moment. */
  readonly notBefore: Date;
  readonly queuedAt: Date;
  /** The moment the member was told their pictures go out. */
  readonly toldUntil?: Date;
}

export type QueuedChange = Partial<Pick<QueuedUpload, "replyId" | "sent" | "tries" | "notBefore" | "toldUntil">>;

interface Row {
  upload_key: string;
  channel_id: string;
  message_id: string;
  reply_id: string | null;
  sent: number;
  tries: number;
  not_before: string;
  queued_at: string;
  told_until: string | null;
}

/**
 * The uploads waiting to be sent, so a spike of posts or a restart loses none. A row goes once its pictures
 * are with the sheet or the upload failed for good.
 */
export class UploadQueueStore {
  constructor(private readonly db: DatabaseSync) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS upload_queue (
        upload_key TEXT PRIMARY KEY,
        channel_id TEXT NOT NULL,
        message_id TEXT NOT NULL,
        reply_id   TEXT,
        sent       INTEGER NOT NULL,
        tries      INTEGER NOT NULL,
        not_before TEXT NOT NULL,
        queued_at  TEXT NOT NULL,
        told_until TEXT
      ) STRICT;
    `);
  }

  /** Queues an upload; one already queued under this key stays as it is. */
  add(u: Pick<QueuedUpload, "key" | "channelId" | "messageId" | "replyId" | "queuedAt">): void {
    this.db
      .prepare(
        `INSERT INTO upload_queue (upload_key, channel_id, message_id, reply_id, sent, tries, not_before, queued_at)
         VALUES (?, ?, ?, ?, 0, 0, ?, ?) ON CONFLICT (upload_key) DO NOTHING`,
      )
      .run(u.key, u.channelId, u.messageId, u.replyId ?? null, u.queuedAt.toISOString(), u.queuedAt.toISOString());
  }

  /** In the order they were queued. */
  all(): QueuedUpload[] {
    const rows = this.db.prepare("SELECT * FROM upload_queue ORDER BY queued_at, rowid").all() as unknown as Row[];
    return rows.map((r) => ({
      key: r.upload_key,
      channelId: r.channel_id,
      messageId: r.message_id,
      ...(r.reply_id ? { replyId: r.reply_id } : {}),
      sent: r.sent,
      tries: r.tries,
      notBefore: new Date(r.not_before),
      queuedAt: new Date(r.queued_at),
      ...(r.told_until ? { toldUntil: new Date(r.told_until) } : {}),
    }));
  }

  update(key: string, change: QueuedChange): void {
    const set: string[] = [];
    const values: (string | number)[] = [];
    const put = (column: string, value: string | number | undefined) => {
      if (value === undefined) return;
      set.push(`${column} = ?`);
      values.push(value);
    };
    put("reply_id", change.replyId);
    put("sent", change.sent);
    put("tries", change.tries);
    put("not_before", change.notBefore?.toISOString());
    put("told_until", change.toldUntil?.toISOString());
    if (set.length) this.db.prepare(`UPDATE upload_queue SET ${set.join(", ")} WHERE upload_key = ?`).run(...values, key);
  }

  remove(key: string): void {
    this.db.prepare("DELETE FROM upload_queue WHERE upload_key = ?").run(key);
  }
}
