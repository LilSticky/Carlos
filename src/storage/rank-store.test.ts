import { describe, expect, it } from "vitest";
import { openMemoryDatabase } from "./link-store.js";
import { RankStore } from "./rank-store.js";

describe("RankStore", () => {
  it("keeps the waits oldest first, once each, until removed", () => {
    const store = new RankStore(openMemoryDatabase());
    const late = { uploadId: "dc-2", channelId: "c", messageId: "2", sentAt: new Date("2026-11-26T11:00:00Z") };
    const early = { uploadId: "dc-1", channelId: "c", messageId: "1", sentAt: new Date("2026-11-26T10:00:00Z") };
    store.add(late);
    store.add(early);
    store.add({ ...early, messageId: "other" });
    expect(store.waiting()).toEqual([early, late]);
    store.remove("dc-1");
    expect(store.waiting()).toEqual([late]);
  });
});
