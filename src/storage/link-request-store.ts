import type { DatabaseSync } from "node:sqlite";

/** A name someone picked that an R4 or R5 still has to confirm, and the card that asks for it. */
export interface LinkRequest {
  readonly discordId: string;
  readonly member: string;
  readonly channelId: string;
  readonly messageId: string;
}

/** The open requests, one per Discord account, so pressing twice asks once and the cards survive a restart. */
export class LinkRequestStore {
  constructor(private readonly db: DatabaseSync) {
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

  of(discordId: string): LinkRequest | undefined {
    return this.db
      .prepare("SELECT discord_id AS discordId, member, channel_id AS channelId, message_id AS messageId FROM link_requests WHERE discord_id = ?")
      .get(discordId) as unknown as LinkRequest | undefined;
  }

  save(r: LinkRequest, at: Date): void {
    this.db
      .prepare("INSERT OR REPLACE INTO link_requests (discord_id, member, channel_id, message_id, at) VALUES (?, ?, ?, ?, ?)")
      .run(r.discordId, r.member, r.channelId, r.messageId, at.toISOString());
  }

  remove(discordId: string): void {
    this.db.prepare("DELETE FROM link_requests WHERE discord_id = ?").run(discordId);
  }
}
