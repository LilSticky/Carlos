import type { Client } from "discord.js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DAILY_LEAD_MS } from "../coachman/daily.js";
import { SheetError } from "../sheet/sheet.js";
import { DailyStore } from "../storage/daily-store.js";
import { openMemoryDatabase } from "../storage/link-store.js";
import { startDailyBoard } from "./daily-board.js";

const SETUP = Date.parse("2026-11-26T19:30:00Z");
const MIN = 60_000;

beforeEach(() => void vi.useFakeTimers({ now: SETUP - DAILY_LEAD_MS }));
afterEach(() => void vi.useRealTimers());

function board() {
  let coach: string | undefined;
  const callSheet = vi.fn(async () => {
    if (!coach) throw new SheetError("No coachman for Day VI yet. Fill in the schedule first.", true);
    return { text: "Choo choo!", day: "2026-11-26", coach, fromAt: SETUP, byAt: SETUP + 30 * MIN };
  });
  const send = vi.fn(async (_m: unknown) => ({ id: "222" }));
  const client = { channels: { fetch: async () => ({ isSendable: () => true, send }) } } as unknown as Client;
  const log = vi.fn();
  const stop = startDailyBoard(client, {
    callSheet,
    store: new DailyStore(openMemoryDatabase()),
    channelId: "111",
    discordOf: () => undefined,
    now: () => new Date(),
    log,
  });
  return { callSheet, send, log, stop, choose: (name: string) => void (coach = name) };
}

it("asks only every quarter hour while the day has no coachman", async () => {
  const b = board();
  await vi.advanceTimersByTimeAsync(14 * MIN);
  expect(b.callSheet).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(46 * MIN);
  expect(b.callSheet).toHaveBeenCalledTimes(5);
  expect(b.log).toHaveBeenCalledTimes(1);
  expect(b.send).not.toHaveBeenCalled();
  b.stop();
});

it("posts once within a quarter hour after a coachman is chosen", async () => {
  const b = board();
  await vi.advanceTimersByTimeAsync(5 * MIN);
  b.choose("Alpha");
  await vi.advanceTimersByTimeAsync(10 * MIN);
  expect(b.send).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(b.send.mock.calls[0]![0])).toContain("Alpha");
  await vi.advanceTimersByTimeAsync(60 * MIN);
  expect(b.send).toHaveBeenCalledTimes(1);
  b.stop();
});
