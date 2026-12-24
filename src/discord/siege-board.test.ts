import type { Client } from "discord.js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { openMemoryDatabase } from "../storage/link-store.js";
import { SiegeStore } from "../storage/siege-store.js";
import { startSiegeBoard } from "./siege-board.js";

const START = Date.parse("2026-11-26T22:00:00Z");
const min = (n: number) => new Date(START + n * 60_000);

beforeEach(() => void vi.useFakeTimers({ now: min(-30) }));
afterEach(() => void vi.useRealTimers());

function board(members: number) {
  const send = vi.fn(async (_m: unknown) => ({ id: "222" }));
  const client = { channels: { fetch: async () => ({ isSendable: () => true, send }) } } as unknown as Client;
  const answer = () => ({ run: "2026-11-26 20:00", start: min(0).toISOString(), opens: min(-15).toISOString(), closes: min(45).toISOString(), members: new Date() < min(-15) ? null : members });
  const deps = { callSheet: async () => answer(), store: new SiegeStore(openMemoryDatabase()), channelId: "111", origin: "https://site.example", now: () => new Date(), log: () => undefined };
  return { send, stop: startSiegeBoard(client, deps), again: () => startSiegeBoard(client, deps) };
}

it("posts the link once when the list opens, and not again after a restart", async () => {
  const b = board(7);
  await vi.advanceTimersByTimeAsync(14 * 60_000);
  expect(b.send).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(2 * 60_000);
  expect(b.send).toHaveBeenCalledTimes(1);
  const post = JSON.stringify(b.send.mock.calls[0]![0]);
  expect(post).toContain("7 members need a squad");
  expect(post).toContain("https://site.example/#/siege");
  b.stop();
  const stop = b.again();
  await vi.advanceTimersByTimeAsync(20 * 60_000);
  expect(b.send).toHaveBeenCalledTimes(1);
  stop();
});

it("calls nobody when everyone holds alone", async () => {
  const b = board(0);
  await vi.advanceTimersByTimeAsync(60 * 60_000);
  expect(b.send).not.toHaveBeenCalled();
  b.stop();
});
