import { describe, expect, it } from "vitest";
import { openMemoryDatabase } from "../storage/link-store.js";
import { UploadQueueStore, type QueuedUpload } from "../storage/upload-queue-store.js";
import { MAX_AGE_MS, runQueue, waitFor, type QueueDeps, type QueueOutcome } from "./queue.js";

const T0 = new Date("2026-12-02T10:00:00Z");
const after = (ms: number) => new Date(T0.getTime() + ms);
const sentOk: QueueOutcome = { kind: "sent", member: "Alpha", count: 3, skipped: 0 };
const hourFull = (sent: number): QueueOutcome => ({ kind: "failed", error: "Limit.", setup: false, sent, count: 3, retryAfter: 600 });
const busy = (sent = 0): QueueOutcome => ({ kind: "failed", error: "Busy.", setup: false, sent, count: 3 });

function setup(send: (item: QueuedUpload, onSent: (n: number) => void) => Promise<QueueOutcome> | QueueOutcome) {
  const store = new UploadQueueStore(openMemoryDatabase());
  const clock = { now: T0 };
  const settled: [string, string, number][] = [];
  const noticed: [string, Date][] = [];
  const logs: string[] = [];
  const d: QueueDeps = {
    store,
    send: async (item, onSent) => send(item, onSent),
    settle: async (item, outcome) => {
      settled.push([item.key, outcome.kind, item.sent]);
    },
    notice: async (item, until) => {
      noticed.push([item.key, until]);
      return `reply-${item.key}`;
    },
    now: () => clock.now,
    log: (line) => logs.push(line),
  };
  const add = (key: string, minute = 0) => store.add({ key, channelId: "c", messageId: key, queuedAt: after(minute * 60_000) });
  return { d, store, clock, settled, noticed, logs, add };
}

describe("runQueue", () => {
  it("sends the queued uploads one after the other, oldest first, and empties the queue", async () => {
    const order: string[] = [];
    let running = 0;
    const t = setup(async (item) => {
      expect(++running).toBe(1);
      order.push(item.key);
      await Promise.resolve();
      running--;
      return sentOk;
    });
    t.add("b", 1);
    t.add("a", 0);
    t.clock.now = after(120_000);
    expect(await runQueue(t.d)).toBeUndefined();
    expect(order).toEqual(["a", "b"]);
    expect(t.settled).toEqual([
      ["a", "sent", 0],
      ["b", "sent", 0],
    ]);
    expect(t.store.all()).toEqual([]);
    expect(t.noticed).toEqual([]);
  });

  it("waits out the sheet's hourly limit, tells everyone in line once, then goes on with the picture it stopped at", async () => {
    const calls: [string, number][] = [];
    let full = true;
    const t = setup((item, onSent) => {
      calls.push([item.key, item.sent]);
      if (item.key === "a" && full) {
        onSent(1);
        onSent(2);
        return hourFull(2);
      }
      return sentOk;
    });
    t.add("a");
    t.add("b", 1);
    t.clock.now = after(60_000);

    const next = await runQueue(t.d);
    expect(next).toEqual(after(60_000 + 600_000 + 5_000));
    expect(calls).toEqual([["a", 0]]);
    expect(t.settled).toEqual([]);
    expect(t.store.all().map((u) => [u.key, u.sent, u.tries, u.replyId])).toEqual([
      ["a", 2, 0, "reply-a"],
      ["b", 0, 0, "reply-b"],
    ]);
    expect(t.noticed).toEqual([
      ["a", next],
      ["b", next],
    ]);

    // too early: nothing is sent, nobody is told twice, a late post in the same wait is told too
    t.add("c", 2);
    t.clock.now = after(300_000);
    expect(await runQueue(t.d)).toEqual(next);
    expect(calls).toHaveLength(1);
    expect(t.noticed.map((n) => n[0])).toEqual(["a", "b", "c"]);

    full = false;
    t.clock.now = next!;
    expect(await runQueue(t.d)).toBeUndefined();
    expect(calls.slice(1)).toEqual([
      ["a", 2],
      ["b", 0],
      ["c", 0],
    ]);
    expect(t.settled.map((s) => s[0])).toEqual(["a", "b", "c"]);
  });

  it("backs off a little longer each time the sheet is busy, keeps trying for a day, then fails", async () => {
    const t = setup(() => busy());
    t.add("a");
    const waits: number[] = [];
    for (let i = 0; i < 100; i++) {
      const next = await runQueue(t.d);
      if (!next) break;
      waits.push((next.getTime() - t.clock.now.getTime()) / 60_000);
      t.clock.now = next;
    }
    expect(waits.slice(0, 8)).toEqual([1, 2, 5, 10, 20, 30, 30, 30]);
    expect(waits.slice(8).every((w) => w === 30)).toBe(true);
    expect(t.clock.now.getTime() - T0.getTime()).toBeGreaterThan(MAX_AGE_MS);
    expect(t.settled).toEqual([["a", "failed", 0]]);
    expect(t.store.all()).toEqual([]);
  });

  it("does not announce a wait shorter than a minute", async () => {
    const t = setup(() => ({ kind: "failed", error: "Limit.", setup: false, sent: 0, count: 1, retryAfter: 20 }));
    t.add("a");
    expect(await runQueue(t.d)).toEqual(after(25_000));
    expect(t.noticed).toEqual([]);
  });

  it("settles what no waiting fixes at once and goes on with the next", async () => {
    const outcomes: Record<string, QueueOutcome> = {
      a: { kind: "not-linked" },
      b: { kind: "gone" },
      c: { kind: "failed", error: "Not connected.", setup: true, sent: 0, count: 2 },
      d: sentOk,
    };
    const t = setup((item) => outcomes[item.key]!);
    for (const [i, key] of ["a", "b", "c", "d"].entries()) t.add(key, i);
    t.clock.now = after(600_000);
    expect(await runQueue(t.d)).toBeUndefined();
    expect(t.settled.map((s) => [s[0], s[1]])).toEqual([
      ["a", "not-linked"],
      ["b", "gone"],
      ["c", "failed"],
      ["d", "sent"],
    ]);
  });

  it("treats a crash while sending as a failure for good, keeping what the sheet took, and goes on", async () => {
    const t = setup((item, onSent) => {
      if (item.key === "a") {
        onSent(1);
        throw new Error("boom");
      }
      return sentOk;
    });
    t.add("a");
    t.add("b", 1);
    t.clock.now = after(120_000);
    expect(await runQueue(t.d)).toBeUndefined();
    expect(t.settled).toEqual([
      ["a", "failed", 1],
      ["b", "sent", 0],
    ]);
    expect(t.logs.join("\n")).toContain("boom");
  });
});

describe("waitFor", () => {
  const item: QueuedUpload = { key: "a", channelId: "c", messageId: "a", sent: 0, tries: 0, notBefore: T0, queuedAt: T0 };

  it("does not count the hourly limit as a try, but stops waiting after a day", () => {
    expect(waitFor({ ...item, tries: 7 }, hourFull(0), T0)).toEqual({ until: after(605_000), tries: 7 });
    expect(waitFor({ ...item, tries: 40 }, busy(), T0)).toEqual({ until: after(30 * 60_000), tries: 41 });
    expect(waitFor(item, hourFull(0), after(MAX_AGE_MS + 1))).toBeUndefined();
    expect(waitFor(item, busy(), after(MAX_AGE_MS + 1))).toBeUndefined();
  });

  it("never waits on a sent upload or a setup fault", () => {
    expect(waitFor(item, sentOk, T0)).toBeUndefined();
    expect(waitFor(item, { kind: "unreadable", index: 0 }, T0)).toBeUndefined();
    expect(waitFor(item, { kind: "failed", error: "x", setup: true, sent: 0, count: 1, retryAfter: 60 }, T0)).toBeUndefined();
  });
});
