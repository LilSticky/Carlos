import type { DatabaseSync } from "node:sqlite";

/** The Undead Sieges whose link Carlos posted, so a restart posts nothing twice. */
export class SiegeStore {
  constructor(private readonly db: DatabaseSync) {
    // from the time of the sign-up: plan_posted_at now says when the link was posted (or was not needed)
    db.exec(`
      CREATE TABLE IF NOT EXISTS siege_posts (
        run               TEXT PRIMARY KEY,
        channel_id        TEXT NOT NULL,
        invite_message_id TEXT,
        plan_posted_at    TEXT
      ) STRICT;
    `);
  }

  posted(run: string): boolean {
    return !!this.db.prepare("SELECT 1 FROM siege_posts WHERE run = ? AND plan_posted_at IS NOT NULL").get(run);
  }

  /** Siege `run` is dealt with; `messageId` null when nothing was posted. */
  keep(run: string, channelId: string, messageId: string | null, at: Date): void {
    this.db
      .prepare(
        `INSERT INTO siege_posts (run, channel_id, invite_message_id, plan_posted_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (run) DO UPDATE SET plan_posted_at = excluded.plan_posted_at`,
      )
      .run(run, channelId, messageId, at.toISOString());
  }
}
