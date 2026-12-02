import { describe, expect, it } from "vitest";
import { openMemoryDatabase } from "./link-store.js";
import { UploadQueueStore } from "./upload-queue-store.js";

const at = (time: string) => new Date(`2026-12-02T${time}:00Z`);

describe("UploadQueueStore", () => {
  it("keeps the uploads in the order they were queued, once each, until removed", () => {
    const store = new UploadQueueStore(openMemoryDatabase());
    store.add({ key: "2", channelId: "c", messageId: "2", queuedAt: at("10:01") });
    store.add({ key: "1", channelId: "c", messageId: "1", queuedAt: at("10:00") });
    store.add({ key: "1", channelId: "c", messageId: "other", queuedAt: at("10:05") });
    expect(store.all()).toEqual([
      { key: "1", channelId: "c", messageId: "1", sent: 0, tries: 0, notBefore: at("10:00"), queuedAt: at("10:00") },
      { key: "2", channelId: "c", messageId: "2", sent: 0, tries: 0, notBefore: at("10:01"), queuedAt: at("10:01") },
    ]);
    store.remove("1");
    expect(store.all().map((u) => u.key)).toEqual(["2"]);
  });

  it("keeps a retry's reply, and notes progress, waits and what the member was told", () => {
    const store = new UploadQueueStore(openMemoryDatabase());
    store.add({ key: "9", channelId: "c", messageId: "1", replyId: "r1", queuedAt: at("10:00") });
    store.update("9", { sent: 3, tries: 1, notBefore: at("11:00"), toldUntil: at("11:00") });
    store.update("9", {});
    expect(store.all()).toEqual([
      { key: "9", channelId: "c", messageId: "1", replyId: "r1", sent: 3, tries: 1, notBefore: at("11:00"), queuedAt: at("10:00"), toldUntil: at("11:00") },
    ]);
    store.update("9", { replyId: "r2" });
    expect(store.all()[0]?.replyId).toBe("r2");
  });
});
