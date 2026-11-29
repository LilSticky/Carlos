import { describe, expect, it } from "vitest";
import type { OverlayUpload } from "../sheet/sheet.js";
import { openMemoryDatabase } from "../storage/link-store.js";
import { OverlayStore } from "../storage/overlay-store.js";
import { RankStore } from "../storage/rank-store.js";
import { OVERLAY_POSTS_PER_ROUND, overlayPostText, postOverlayUploads } from "./overlay-posts.js";

const start = new Date("2026-11-29T20:00:00Z");
const upload = (n: number, count = 2): OverlayUpload => ({
  uploadId: `ovl-pc-${String(n).padStart(4, "0")}`,
  member: "Alpha",
  at: new Date(start.getTime() + n * 60_000),
  count,
});

function setup(uploads: OverlayUpload[]) {
  const db = openMemoryDatabase();
  const store = new OverlayStore(db);
  const ranks = new RankStore(db);
  const asked: Date[] = [];
  const posts: { text: string; pictures: number }[] = [];
  let now = start;
  const deps = {
    sheet: {
      overlayUploads: async (since: Date) => {
        asked.push(since);
        return uploads.filter((u) => u.at > since);
      },
      overlayPicture: async (_id: string, i: number) => new Uint8Array([0xff, 0xd8, i]),
    },
    store,
    ranks,
    discordOf: (m: string) => (m === "Alpha" ? "111" : undefined),
    post: async (text: string, pictures: readonly Uint8Array[]) => {
      posts.push({ text, pictures: pictures.length });
      return { channelId: "upload", messageId: `m${posts.length}` };
    },
    now: () => now,
  };
  return { db, deps, store, ranks, asked, posts, later: (ms: number) => (now = new Date(now.getTime() + ms)) };
}

describe("postOverlayUploads", () => {
  it("posts each new overlay upload once, with its pictures, and waits for its rank", async () => {
    const t = setup([upload(1), upload(2, 1)]);
    expect(await postOverlayUploads(t.deps)).toBe(2);
    expect(t.posts).toEqual([
      { text: "📷 <@111> sent 2 screenshots with the overlay.", pictures: 2 },
      { text: "📷 <@111> sent a screenshot with the overlay.", pictures: 1 },
    ]);
    expect(t.ranks.waiting().map((w) => [w.uploadId, w.messageId])).toEqual([["ovl-pc-0001", "m1"], ["ovl-pc-0002", "m2"]]);
    t.later(120_000);
    expect(await postOverlayUploads(t.deps)).toBe(0);
    expect(t.posts).toHaveLength(2);
  });

  it("asks only for uploads since Carlos first watched, also after a restart", async () => {
    const t = setup([]);
    await postOverlayUploads(t.deps);
    t.later(3_600_000);
    await postOverlayUploads({ ...t.deps, store: new OverlayStore(t.db) });
    expect(t.asked).toEqual([start, start]);
  });

  it("posts a long queue a few at a time", async () => {
    const t = setup(Array.from({ length: OVERLAY_POSTS_PER_ROUND + 2 }, (_, i) => upload(i + 1)));
    expect(await postOverlayUploads(t.deps)).toBe(OVERLAY_POSTS_PER_ROUND);
    expect(await postOverlayUploads(t.deps)).toBe(2);
  });

  it("tries an upload again next round when a picture cannot be fetched", async () => {
    const t = setup([upload(1)]);
    let fail = true;
    const sheet = {
      ...t.deps.sheet,
      overlayPicture: async (id: string, i: number) => {
        if (fail) throw new Error("busy");
        return t.deps.sheet.overlayPicture(id, i);
      },
    };
    await expect(postOverlayUploads({ ...t.deps, sheet })).rejects.toThrow("busy");
    fail = false;
    expect(await postOverlayUploads({ ...t.deps, sheet })).toBe(1);
  });
});

describe("overlayPostText", () => {
  it("names a member without a linked account in bold", () => {
    expect(overlayPostText({ ...upload(1), member: "Beta" }, undefined)).toBe("📷 **Beta** sent 2 screenshots with the overlay.");
  });
});
