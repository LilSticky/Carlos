/**
 * The Discord accounts Carlos knows as members, so he can tell who left: an account here without a link any more
 * becomes a Guest. Accounts that never linked are not here, and Carlos never takes a role from them.
 */
export class RoleStore {
    db;
    constructor(db) {
        this.db = db;
        db.exec(`
      CREATE TABLE IF NOT EXISTS role_members (
        discord_id TEXT PRIMARY KEY,
        gone_since TEXT
      ) STRICT;
    `);
    }
    /** The account is linked to a current member. */
    seen(discordId) {
        this.db
            .prepare("INSERT INTO role_members (discord_id) VALUES (?) ON CONFLICT (discord_id) DO UPDATE SET gone_since = NULL")
            .run(discordId);
    }
    all() {
        return this.db.prepare("SELECT discord_id AS id FROM role_members ORDER BY discord_id").all().map((r) => r.id);
    }
    /** The account has no link any more; since when (the first time counts). */
    gone(discordId, now) {
        this.db.prepare("UPDATE role_members SET gone_since = ? WHERE discord_id = ? AND gone_since IS NULL").run(now.toISOString(), discordId);
        const row = this.db.prepare("SELECT gone_since AS at FROM role_members WHERE discord_id = ?").get(discordId);
        return row ? new Date(row.at) : now;
    }
    /** The account is a Guest now: nothing left to take. */
    forget(discordId) {
        this.db.prepare("DELETE FROM role_members WHERE discord_id = ?").run(discordId);
    }
}
//# sourceMappingURL=role-store.js.map