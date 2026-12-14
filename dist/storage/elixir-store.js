/** The Elixir Scramble sign-up card of each week, so a restart neither posts twice nor loses the card to update. */
export class ElixirStore {
    db;
    constructor(db) {
        this.db = db;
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
    posts(week) {
        const row = this.db.prepare("SELECT channel_id, message_id, shown, closed_at FROM elixir_posts WHERE week = ?").get(week);
        return { channelId: row?.channel_id ?? null, messageId: row?.message_id ?? null, closed: !!row?.closed_at, shown: row?.shown ?? null };
    }
    posted(week, channelId, messageId, shown) {
        this.db
            .prepare(`INSERT INTO elixir_posts (week, channel_id, message_id, shown) VALUES (?, ?, ?, ?)
         ON CONFLICT (week) DO UPDATE SET channel_id = excluded.channel_id, message_id = excluded.message_id, shown = excluded.shown`)
            .run(week, channelId, messageId, shown);
    }
    shown(week, shown) {
        this.db.prepare("UPDATE elixir_posts SET shown = ? WHERE week = ?").run(shown, week);
    }
    closed(week, at) {
        this.db.prepare("UPDATE elixir_posts SET closed_at = ? WHERE week = ?").run(at.toISOString(), week);
    }
}
//# sourceMappingURL=elixir-store.js.map