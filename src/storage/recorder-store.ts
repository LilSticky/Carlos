import type { DatabaseSync } from "node:sqlite";

/**
 * LAP Recorder uploads Carlos posted in the upload channel, so a restart never posts one twice, and the moment
 * Carlos first watched for them: uploads from before then stay unposted (no flood of old screenshots).
 */
export class RecorderStore {
  constructor(private readonly db: DatabaseSync) {
    // the overlay app became LAP Recorder (2026-12-04): its tables follow the name, with what they hold
    const has = (t: string) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
    if (has("overlay_posts")) db.exec("ALTER TABLE overlay_posts RENAME TO recorder_posts");
    if (has("overlay_watch")) db.exec("ALTER TABLE overlay_watch RENAME TO recorder_watch");
    db.exec(`
      CREATE TABLE IF NOT EXISTS recorder_posts (
        upload_id  TEXT PRIMARY KEY,
        message_id TEXT NOT NULL,
        posted_at  TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS recorder_watch (
        id    INTEGER PRIMARY KEY CHECK (id = 1),
        since TEXT NOT NULL
      ) STRICT;
    `);
  }

  /** When Carlos started watching; set to `now` the first time it is asked. */
  since(now: Date): Date {
    this.db.prepare("INSERT INTO recorder_watch (id, since) VALUES (1, ?) ON CONFLICT (id) DO NOTHING").run(now.toISOString());
    const row = this.db.prepare("SELECT since FROM recorder_watch WHERE id = 1").get() as { since: string };
    return new Date(row.since);
  }

  posted(uploadId: string): boolean {
    return !!this.db.prepare("SELECT 1 FROM recorder_posts WHERE upload_id = ?").get(uploadId);
  }

  add(uploadId: string, messageId: string, at: Date): void {
    this.db
      .prepare("INSERT INTO recorder_posts (upload_id, message_id, posted_at) VALUES (?, ?, ?) ON CONFLICT (upload_id) DO NOTHING")
      .run(uploadId, messageId, at.toISOString());
  }

  /** Forgets posts older than `before`: the sheet no longer lists those uploads. */
  prune(before: Date): void {
    this.db.prepare("DELETE FROM recorder_posts WHERE posted_at < ?").run(before.toISOString());
  }
}
