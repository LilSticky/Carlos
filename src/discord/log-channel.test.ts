import { afterEach, describe, expect, it, vi } from "vitest";
import { LogChannel, summary, type Happening } from "./log-channel.js";

const at = (hhmm: string) => new Date(`2026-11-30T${hhmm}:00Z`);
const happening = (line: string, first: string, last = first, count = 1): Happening => ({
  line,
  first: at(first),
  last: at(last),
  count,
});

describe("summary", () => {
  it("names the time span and counts repeated events once", () => {
    expect(summary([happening("Carlos is online.", "10:00"), happening("anna (1): /rotation", "10:01", "10:07", 3)])).toBe(
      "**10:00–10:07 UTC** · 4 events\n```\n10:00 Carlos is online.\n10:01–10:07 anna (1): /rotation (×3)\n```",
    );
  });

  it("fits into one message and counts what is left out", () => {
    const many = Array.from({ length: 100 }, (_, n) => happening(`${n} ${"x".repeat(100)}`, "10:00"));
    const text = summary(many);
    expect(text.length).toBeLessThanOrEqual(2000);
    expect(text).toMatch(/… and \d+ more\n```$/);
  });

  it("cannot close the code block early", () => {
    expect(summary([happening("a ``` b", "10:00")])).toContain("10:00 a ''' b");
  });
});

describe("LogChannel", () => {
  afterEach(() => vi.useRealTimers());

  it("sends at most one summary per window, starting with the first event", async () => {
    vi.useFakeTimers({ now: at("10:00") });
    const sent: string[] = [];
    const channel = new LogChannel();
    channel.attach(async (text) => {
      sent.push(text);
    });
    channel.push("one");
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    channel.push("one");
    channel.push("two");
    expect(sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("3 events");
    expect(sent[0]).toContain("10:00–10:05 one (×2)");
    await vi.advanceTimersByTimeAsync(30 * 60_000);
    expect(sent).toHaveLength(1);
  });

  it("keeps events until the channel is attached", async () => {
    const sent: string[] = [];
    const channel = new LogChannel(60_000);
    channel.push("one");
    await channel.flush();
    expect(sent).toEqual([]);
    channel.attach(async (text) => {
      sent.push(text);
    });
    await channel.flush();
    expect(sent).toHaveLength(1);
  });

  it("does not log its own failed sends", async () => {
    const channel = new LogChannel(60_000);
    let calls = 0;
    channel.attach(async () => {
      calls++;
      throw new Error("Missing Access");
    });
    channel.push("one");
    await channel.flush();
    await channel.flush();
    expect(calls).toBe(1);
  });
});
