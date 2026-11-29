import { describe, expect, it } from "vitest";
import type { IntelRank, UploadRank } from "../sheet/sheet.js";
import { openMemoryDatabase } from "../storage/link-store.js";
import { RankStore, type RankWait } from "../storage/rank-store.js";
import { rankReactions, showRanks, starEmojis, tierEmoji } from "./rank.js";

const NOW = new Date("2026-11-26T12:00:00Z");
const wait = (n: number, hoursAgo = 1): RankWait => ({
  uploadId: `dc-${n}`,
  channelId: "upload",
  messageId: String(n),
  sentAt: new Date(NOW.getTime() - hoursAgo * 3_600_000),
});
const done = (n: number, rank: IntelRank | null, points = 10): UploadRank => ({ uploadId: `dc-${n}`, status: "done", points, rank });

describe("rank emojis", () => {
  const stars = ["star6", "star2", "star10", "star1", "Star3", "star_4", "star5"].map((name, i) => ({ name, id: `s${i}` }));
  const server = [{ name: "R", id: "r" }, { name: "SR", id: "sr" }, { name: "rank_ssr", id: "ssr" }, { name: "UR", id: "ur" }, ...stars];

  it("reads the alliance server's emojis: n_, r_, sr, ssr, ur and star1 .. star6", () => {
    const ours = ["n_", "r_", "sr", "ssr", "ur", "star1", "star2", "star3", "star4", "star5", "star6"].map((name) => ({ name, id: name }));
    expect(rankReactions({ tier: "N", stars: 6 }, ours)).toEqual(["n_", "star1", "star2", "star3", "star4", "star5", "star6"]);
    expect(rankReactions({ tier: "R", stars: 2 }, ours)).toEqual(["r_", "star1", "star2"]);
    expect(rankReactions({ tier: "SR", stars: 1 }, ours)).toEqual(["sr", "star1"]);
    expect(rankReactions({ tier: "SSR", stars: 3 }, ours)).toEqual(["ssr", "star1", "star2", "star3"]);
    expect(rankReactions({ tier: "UR", stars: 5 }, ours)).toEqual(["ur", "star1", "star2", "star3", "star4", "star5"]);
  });

  it("finds each rarity by a word of the emoji name, never mixing SR and SSR", () => {
    expect(tierEmoji("R", server)).toBe("r");
    expect(tierEmoji("SR", server)).toBe("sr");
    expect(tierEmoji("SSR", server)).toBe("ssr");
    expect(tierEmoji("UR", server)).toBe("ur");
    expect(tierEmoji("N", server)).toBeUndefined();
  });

  it("orders the star emojis by name, numbers as numbers", () => {
    expect(starEmojis(server)).toEqual(["s3", "s1", "s4", "s5", "s6", "s0", "s2"]);
  });

  it("reacts with the rarity, then one star emoji per star", () => {
    expect(rankReactions({ tier: "SSR", stars: 4 }, server)).toEqual(["ssr", "s3", "s1", "s4", "s5"]);
    expect(rankReactions({ tier: "UR", stars: 6 }, server)).toEqual(["ur", "s3", "s1", "s4", "s5", "s6", "s0"]);
    expect(rankReactions({ tier: "R", stars: 1 }, server)).toEqual(["r", "s3"]);
  });

  it("falls back while emojis are missing: a coloured square, a keycap when stars are short", () => {
    expect(rankReactions({ tier: "N", stars: 2 }, server)).toEqual(["⬜", "s3", "s1"]);
    expect(rankReactions({ tier: "SR", stars: 3 }, [])).toEqual(["🟦", "3️⃣"]);
    expect(rankReactions({ tier: "UR", stars: 6 }, server.slice(0, 6))).toEqual(["ur", "6️⃣"]);
    expect(rankReactions({ tier: "R", stars: 2 }, [])).toEqual(["🟩", "2️⃣"]);
  });
});

describe("showRanks", () => {
  function setup(answer: (ids: readonly string[]) => UploadRank[], gone: ReadonlySet<string> = new Set()) {
    const store = new RankStore(openMemoryDatabase());
    const reacted: [string, IntelRank][] = [];
    const asked: string[][] = [];
    const deps = {
      store,
      now: () => NOW,
      sheet: {
        uploadRanks: async (ids: readonly string[]) => {
          asked.push([...ids]);
          return answer(ids);
        },
      },
      react: async (w: RankWait, rank: IntelRank) => {
        if (gone.has(w.messageId)) return false;
        reacted.push([w.messageId, rank]);
        return true;
      },
    };
    return { store, reacted, asked, deps };
  }

  it("reacts on read uploads with a rank and keeps waiting for the unread", async () => {
    const t = setup(() => [
      done(1, { tier: "SSR", stars: 4 }),
      { uploadId: "dc-2", status: "waiting", points: null, rank: null },
      done(3, null, 0),
      { uploadId: "dc-4", status: "gone", points: null, rank: null },
    ]);
    [1, 2, 3, 4].forEach((n) => t.store.add(wait(n)));
    expect(await showRanks(t.deps)).toBe(1);
    expect(t.reacted).toEqual([["1", { tier: "SSR", stars: 4 }]]);
    expect(t.store.waiting().map((w) => w.uploadId)).toEqual(["dc-2"]);
  });

  it("lets go of uploads that waited too long without asking about them", async () => {
    const t = setup((ids) => ids.map((id) => ({ uploadId: id, status: "waiting" as const, points: null, rank: null })));
    t.store.add(wait(1, 4 * 24));
    t.store.add(wait(2, 2 * 24));
    await showRanks(t.deps);
    expect(t.asked).toEqual([["dc-2"]]);
    expect(t.store.waiting().map((w) => w.uploadId)).toEqual(["dc-2"]);
  });

  it("asks in batches of 50 and drops a post that was deleted", async () => {
    const t = setup((ids) => ids.map((id) => done(Number(id.slice(3)), { tier: "SR", stars: 1 })), new Set(["7"]));
    for (let n = 1; n <= 60; n++) t.store.add(wait(n, 60 - n));
    expect(await showRanks(t.deps)).toBe(59);
    expect(t.asked.map((a) => a.length)).toEqual([50, 10]);
    expect(t.store.waiting()).toEqual([]);
  });

  it("gives a post with several uploads one reaction, the best rank, once all of them are read", async () => {
    let second: UploadRank = { uploadId: "dc-2", status: "waiting", points: null, rank: null };
    const t = setup(() => [done(1, { tier: "SR", stars: 5 }), second, done(3, null, 0)]);
    [1, 2, 3].forEach((n) => t.store.add({ ...wait(n), messageId: "post" }));
    expect(await showRanks(t.deps)).toBe(0);
    expect(t.store.waiting()).toHaveLength(3);
    second = done(2, { tier: "SSR", stars: 1 });
    expect(await showRanks(t.deps)).toBe(1);
    expect(t.reacted).toEqual([["post", { tier: "SSR", stars: 1 }]]);
    expect(t.store.waiting()).toEqual([]);
  });

  it("keeps the uploads when the sheet cannot be reached", async () => {
    const t = setup(() => {
      throw new Error("down");
    });
    t.store.add(wait(1));
    await expect(showRanks(t.deps)).rejects.toThrow("down");
    expect(t.store.waiting()).toHaveLength(1);
  });
});
