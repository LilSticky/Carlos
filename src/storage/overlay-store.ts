import type { DatabaseSync } from "node:sqlite";

/**
 * The overlay uploads Carlos posted in the upload channel, so a restart never posts one twice, and the moment
 * Carlos first watched for them: uploads from before then stay unposted (no flood of old screenshots).
 */
export class OverlayStore {
  constructor(private readonly db: DatabaseSync) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS overlay_posts (
        upload_id  TEXT PRIMARY KEY,
        message_id TEXT NOT NULL,
        posted_at  TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS overlay_watch (
        id    INTEGER PRIMARY KEY CHECK (id = 1),
        since TEXT NOT NULL
      ) STRICT;
    `);
  }

  /** When Carlos started watching; set to `now` the first time it is asked. */
  since(now: Date): Date {
    this.db.prepare("INSERT INTO overlay_watch (id, since) VALUES (1, ?) ON CONFLICT (id) DO NOTHING").run(now.toISOString());
    const row = this.db.prepare("SELECT since FROM overlay_watch WHERE id = 1").get() as { since: string };
    return new Date(row.since);
  }

  posted(uploadId: string): boolean {
    return !!this.db.prepare("SELECT 1 FROM overlay_posts WHERE upload_id = ?").get(uploadId);
  }

  add(uploadId: string, messageId: string, at: Date): void {
    this.db
      .prepare("INSERT INTO overlay_posts (upload_id, message_id, posted_at) VALUES (?, ?, ?) ON CONFLICT (upload_id) DO NOTHING")
      .run(uploadId, messageId, at.toISOString());
  }

  /** Forgets posts older than `before`: the sheet no longer lists those uploads. */
  prune(before: Date): void {
    this.db.prepare("DELETE FROM overlay_posts WHERE posted_at < ?").run(before.toISOString());
  }
}
