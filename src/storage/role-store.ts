import type { DatabaseSync } from "node:sqlite";

/**
 * The Discord accounts Carlos knows as members, so he can tell who left: an account here without a link any more
 * becomes a Guest. Accounts that never linked are not here, and Carlos never takes a role from them.
 */
export class RoleStore {
  constructor(private readonly db: DatabaseSync) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS role_members (
        discord_id TEXT PRIMARY KEY,
        gone_since TEXT
      ) STRICT;
    `);
  }

  /** The account is linked to a current member. */
  seen(discordId: string): void {
    this.db
      .prepare("INSERT INTO role_members (discord_id) VALUES (?) ON CONFLICT (discord_id) DO UPDATE SET gone_since = NULL")
      .run(discordId);
  }

  all(): string[] {
    return (this.db.prepare("SELECT discord_id AS id FROM role_members ORDER BY discord_id").all() as { id: string }[]).map((r) => r.id);
  }

  /** The account has no link any more; since when (the first time counts). */
  gone(discordId: string, now: Date): Date {
    this.db.prepare("UPDATE role_members SET gone_since = ? WHERE discord_id = ? AND gone_since IS NULL").run(now.toISOString(), discordId);
    const row = this.db.prepare("SELECT gone_since AS at FROM role_members WHERE discord_id = ?").get(discordId) as { at: string } | undefined;
    return row ? new Date(row.at) : now;
  }

  /** The account is a Guest now: nothing left to take. */
  forget(discordId: string): void {
    this.db.prepare("DELETE FROM role_members WHERE discord_id = ?").run(discordId);
  }
}
