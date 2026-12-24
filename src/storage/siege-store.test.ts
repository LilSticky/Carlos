import { expect, it } from "vitest";
import { openMemoryDatabase } from "./link-store.js";
import { SiegeStore } from "./siege-store.js";

it("remembers each siege once, also in a database from before", () => {
  const db = openMemoryDatabase();
  db.exec("CREATE TABLE siege_posts (run TEXT PRIMARY KEY, channel_id TEXT NOT NULL, invite_message_id TEXT, plan_posted_at TEXT, result_posted_at TEXT) STRICT");
  const store = new SiegeStore(db);
  expect(store.posted("2026-11-26 20:00")).toBe(false);
  store.keep("2026-11-26 20:00", "111", "222", new Date());
  store.keep("2026-11-26 20:00", "111", null, new Date());
  expect(new SiegeStore(db).posted("2026-11-26 20:00")).toBe(true);
  expect(store.posted("2026-11-28 20:00")).toBe(false);
});
