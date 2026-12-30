/** The open requests, one per Discord account, so pressing twice asks once and the cards survive a restart. */
export class LinkRequestStore {
    db;
    constructor(db) {
        this.db = db;
        db.exec(`
      CREATE TABLE IF NOT EXISTS link_requests (
        discord_id TEXT PRIMARY KEY,
        member     TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        message_id TEXT NOT NULL,
        at         TEXT NOT NULL
      ) STRICT;
    `);
    }
    of(discordId) {
        return this.db
            .prepare("SELECT discord_id AS discordId, member, channel_id AS channelId, message_id AS messageId FROM link_requests WHERE discord_id = ?")
            .get(discordId);
    }
    save(r, at) {
        this.db
            .prepare("INSERT OR REPLACE INTO link_requests (discord_id, member, channel_id, message_id, at) VALUES (?, ?, ?, ?, ?)")
            .run(r.discordId, r.member, r.channelId, r.messageId, at.toISOString());
    }
    remove(discordId) {
        this.db.prepare("DELETE FROM link_requests WHERE discord_id = ?").run(discordId);
    }
}
//# sourceMappingURL=link-request-store.js.map