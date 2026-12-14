import { describe, expect, it } from "vitest";
import { ElixirStore } from "./elixir-store.js";
import { openMemoryDatabase } from "./link-store.js";

describe("ElixirStore", () => {
  it("remembers each week's card, the counts it shows and when it closed", () => {
    const store = new ElixirStore(openMemoryDatabase());
    expect(store.posts("2026-12-14")).toEqual({ channelId: null, messageId: null, closed: false, shown: null });
    store.posted("2026-12-14", "111", "222", "0/0");
    store.shown("2026-12-14", "3/1");
    expect(store.posts("2026-12-14")).toEqual({ channelId: "111", messageId: "222", closed: false, shown: "3/1" });
    store.closed("2026-12-14", new Date());
    expect(store.posts("2026-12-14").closed).toBe(true);
    expect(store.posts("2026-12-21").messageId).toBeNull();
  });
});
