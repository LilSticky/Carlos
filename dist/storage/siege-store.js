/** The Undead Sieges whose link Carlos posted, so a restart posts nothing twice. */
export class SiegeStore {
    db;
    constructor(db) {
        this.db = db;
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
    posted(run) {
        return !!this.db.prepare("SELECT 1 FROM siege_posts WHERE run = ? AND plan_posted_at IS NOT NULL").get(run);
    }
    /** Siege `run` is dealt with; `messageId` null when nothing was posted. */
    keep(run, channelId, messageId, at) {
        this.db
            .prepare(`INSERT INTO siege_posts (run, channel_id, invite_message_id, plan_posted_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (run) DO UPDATE SET plan_posted_at = excluded.plan_posted_at`)
            .run(run, channelId, messageId, at.toISOString());
    }
}
//# sourceMappingURL=siege-store.js.map