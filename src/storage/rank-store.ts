import type { DatabaseSync } from "node:sqlite";

/** A post in the upload channel whose upload Carlos sent and whose rank it has not shown yet. */
export interface RankWait {
  readonly uploadId: string;
  readonly channelId: string;
  readonly messageId: string;
  readonly sentAt: Date;
}

/**
 * The uploads Carlos waits on for a rank reaction, so a restart does not forget them. A row goes once the rank is
 * shown, the upload earned none, it is gone from the inbox, or it waited too long.
 */
export class RankStore {
  constructor(private readonly db: DatabaseSync) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS rank_waits (
        upload_id  TEXT PRIMARY KEY,
        channel_id TEXT NOT NULL,
        message_id TEXT NOT NULL,
        sent_at    TEXT NOT NULL
      ) STRICT;
    `);
  }

  add(w: RankWait): void {
    this.db
      .prepare(
        `INSERT INTO rank_waits (upload_id, channel_id, message_id, sent_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (upload_id) DO NOTHING`,
      )
      .run(w.uploadId, w.channelId, w.messageId, w.sentAt.toISOString());
  }

  /** The oldest first. */
  waiting(): RankWait[] {
    const rows = this.db.prepare("SELECT upload_id, channel_id, message_id, sent_at FROM rank_waits ORDER BY sent_at").all() as {
      upload_id: string;
      channel_id: string;
      message_id: string;
      sent_at: string;
    }[];
    return rows.map((r) => ({ uploadId: r.upload_id, channelId: r.channel_id, messageId: r.message_id, sentAt: new Date(r.sent_at) }));
  }

  remove(uploadId: string): void {
    this.db.prepare("DELETE FROM rank_waits WHERE upload_id = ?").run(uploadId);
  }
}
