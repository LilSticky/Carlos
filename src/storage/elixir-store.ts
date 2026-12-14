import type { DatabaseSync } from "node:sqlite";
import type { ElixirPosts } from "../elixir/elixir.js";

/** The Elixir Scramble sign-up card of each week, so a restart neither posts twice nor loses the card to update. */
export class ElixirStore {
  constructor(private readonly db: DatabaseSync) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS elixir_posts (
        week       TEXT PRIMARY KEY,
        channel_id TEXT NOT NULL,
        message_id TEXT NOT NULL,
        shown      TEXT,
        closed_at  TEXT
      ) STRICT;
    `);
  }

  posts(week: string): ElixirPosts & { channelId: string | null } {
    const row = this.db.prepare("SELECT channel_id, message_id, shown, closed_at FROM elixir_posts WHERE week = ?").get(week) as
      | { channel_id: string; message_id: string; shown: string | null; closed_at: string | null }
      | undefined;
    return { channelId: row?.channel_id ?? null, messageId: row?.message_id ?? null, closed: !!row?.closed_at, shown: row?.shown ?? null };
  }

  posted(week: string, channelId: string, messageId: string, shown: string): void {
    this.db
      .prepare(
        `INSERT INTO elixir_posts (week, channel_id, message_id, shown) VALUES (?, ?, ?, ?)
         ON CONFLICT (week) DO UPDATE SET channel_id = excluded.channel_id, message_id = excluded.message_id, shown = excluded.shown`,
      )
      .run(week, channelId, messageId, shown);
  }

  shown(week: string, shown: string): void {
    this.db.prepare("UPDATE elixir_posts SET shown = ? WHERE week = ?").run(shown, week);
  }

  closed(week: string, at: Date): void {
    this.db.prepare("UPDATE elixir_posts SET closed_at = ? WHERE week = ?").run(at.toISOString(), week);
  }
}
