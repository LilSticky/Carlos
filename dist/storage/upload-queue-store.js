/**
 * The uploads waiting to be sent, so a spike of posts or a restart loses none. A row goes once its pictures
 * are with the sheet or the upload failed for good.
 */
export class UploadQueueStore {
    db;
    constructor(db) {
        this.db = db;
        db.exec(`
      CREATE TABLE IF NOT EXISTS upload_queue (
        upload_key TEXT PRIMARY KEY,
        channel_id TEXT NOT NULL,
        message_id TEXT NOT NULL,
        reply_id   TEXT,
        sent       INTEGER NOT NULL,
        tries      INTEGER NOT NULL,
        not_before TEXT NOT NULL,
        queued_at  TEXT NOT NULL,
        told_until TEXT
      ) STRICT;
    `);
    }
    /** Queues an upload; one already queued under this key stays as it is. */
    add(u) {
        this.db
            .prepare(`INSERT INTO upload_queue (upload_key, channel_id, message_id, reply_id, sent, tries, not_before, queued_at)
         VALUES (?, ?, ?, ?, 0, 0, ?, ?) ON CONFLICT (upload_key) DO NOTHING`)
            .run(u.key, u.channelId, u.messageId, u.replyId ?? null, u.queuedAt.toISOString(), u.queuedAt.toISOString());
    }
    /** In the order they were queued. */
    all() {
        const rows = this.db.prepare("SELECT * FROM upload_queue ORDER BY queued_at, rowid").all();
        return rows.map((r) => ({
            key: r.upload_key,
            channelId: r.channel_id,
            messageId: r.message_id,
            ...(r.reply_id ? { replyId: r.reply_id } : {}),
            sent: r.sent,
            tries: r.tries,
            notBefore: new Date(r.not_before),
            queuedAt: new Date(r.queued_at),
            ...(r.told_until ? { toldUntil: new Date(r.told_until) } : {}),
        }));
    }
    update(key, change) {
        const set = [];
        const values = [];
        const put = (column, value) => {
            if (value === undefined)
                return;
            set.push(`${column} = ?`);
            values.push(value);
        };
        put("reply_id", change.replyId);
        put("sent", change.sent);
        put("tries", change.tries);
        put("not_before", change.notBefore?.toISOString());
        put("told_until", change.toldUntil?.toISOString());
        if (set.length)
            this.db.prepare(`UPDATE upload_queue SET ${set.join(", ")} WHERE upload_key = ?`).run(...values, key);
    }
    remove(key) {
        this.db.prepare("DELETE FROM upload_queue WHERE upload_key = ?").run(key);
    }
}
//# sourceMappingURL=upload-queue-store.js.map