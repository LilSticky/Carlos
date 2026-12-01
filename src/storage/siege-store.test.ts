import { describe, expect, it } from "vitest";
import { openMemoryDatabase } from "./link-store.js";
import { SiegeStore } from "./siege-store.js";

describe("SiegeStore", () => {
  it("remembers the invitation and the plan of a siege", () => {
    const store = new SiegeStore(openMemoryDatabase());
    expect(store.posts("2026-11-26 20:00")).toEqual({ channelId: null, inviteMessageId: null, planPosted: false, resultPosted: false });
    store.invited("2026-11-26 20:00", "111", "222");
    store.planned("2026-11-26 20:00", "111", new Date());
    expect(store.posts("2026-11-26 20:00")).toEqual({ channelId: "111", inviteMessageId: "222", planPosted: true, resultPosted: false });
    expect(store.posts("2026-11-28 20:00").planPosted).toBe(false);
  });

  it("remembers the result card, also for a siege it posted nothing else for", () => {
    const store = new SiegeStore(openMemoryDatabase());
    store.invited("2026-11-26 20:00", "111", "222");
    store.resultAsked("2026-11-26 20:00", "111", new Date());
    expect(store.posts("2026-11-26 20:00")).toEqual({ channelId: "111", inviteMessageId: "222", planPosted: false, resultPosted: true });
    store.resultAsked("2026-11-30 20:00", "333", new Date());
    expect(store.posts("2026-11-30 20:00")).toEqual({ channelId: "333", inviteMessageId: null, planPosted: false, resultPosted: true });
  });

  it("adds the result column to a database from before", () => {
    const db = openMemoryDatabase();
    db.exec("CREATE TABLE siege_posts (run TEXT PRIMARY KEY, channel_id TEXT NOT NULL, invite_message_id TEXT, plan_posted_at TEXT) STRICT");
    db.exec("INSERT INTO siege_posts (run, channel_id, plan_posted_at) VALUES ('2026-12-01 21:00', '111', '2026-12-01T22:50:00Z')");
    const store = new SiegeStore(db);
    expect(store.posts("2026-12-01 21:00")).toEqual({ channelId: "111", inviteMessageId: null, planPosted: true, resultPosted: false });
    store.resultAsked("2026-12-01 21:00", "111", new Date());
    expect(new SiegeStore(db).posts("2026-12-01 21:00").resultPosted).toBe(true);
  });
});
