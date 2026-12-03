import { describe, expect, it } from "vitest";
import type { OverlayUpload } from "../sheet/sheet.js";
import { openMemoryDatabase } from "../storage/link-store.js";
import { OverlayStore } from "../storage/overlay-store.js";
import { RankStore } from "../storage/rank-store.js";
import { OVERLAY_POSTS_PER_ROUND, OVERLAY_QUIET_MS, overlayGroups, overlayPostText, postOverlayUploads } from "./overlay-posts.js";

const start = new Date("2026-11-29T20:00:00Z");
/** Upload `n`, `n` seconds after the start. */
const upload = (n: number, count = 3, member = "Alpha", via: OverlayUpload["via"] = "overlay"): OverlayUpload => ({
  uploadId: `ovl-pc-${String(n).padStart(4, "0")}`,
  member,
  at: new Date(start.getTime() + n * 1000),
  count,
  via,
});
const ids = (groups: OverlayUpload[][]) => groups.map((g) => g.map((u) => u.uploadId.slice(-2)));
const quietAfter = (n: number) => new Date(start.getTime() + n * 1000 + OVERLAY_QUIET_MS);

function setup(uploads: OverlayUpload[]) {
  const db = openMemoryDatabase();
  const store = new OverlayStore(db);
  store.since(start); // Carlos started watching before these uploads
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
  return { db, deps, store, ranks, asked, posts, at: (t: Date) => (now = t) };
}

describe("overlayGroups", () => {
  it("packs a member's uploads into posts of up to 10 pictures, never splitting one", () => {
    const groups = overlayGroups([upload(1), upload(2), upload(3), upload(4, 2), upload(5, 4)], quietAfter(5));
    expect(ids(groups)).toEqual([["01", "02", "03"], ["04", "05"]]);
  });

  it("holds a member's last post that is not full until they were quiet for a while", () => {
    const list = [upload(1, 10), upload(2), upload(3)];
    expect(ids(overlayGroups(list, new Date(start.getTime() + 10_000)))).toEqual([["01"]]);
    expect(ids(overlayGroups(list, quietAfter(3)))).toEqual([["01"], ["02", "03"]]);
  });

  it("keeps the overlay's and the website's uploads of a member in posts of their own", () => {
    const groups = overlayGroups([upload(1, 2), upload(2, 2, "Alpha", "web"), upload(3, 2)], quietAfter(3));
    expect(ids(groups)).toEqual([["01", "03"], ["02"]]);
  });

  it("keeps members apart, the oldest post first", () => {
    const groups = overlayGroups([upload(1, 2, "Beta"), upload(2, 2), upload(3, 2, "Beta")], quietAfter(3));
    expect(ids(groups)).toEqual([["01", "03"], ["02"]]);
  });
});

describe("postOverlayUploads", () => {
  it("posts one burst as one post, once, and every upload waits for its rank on it", async () => {
    const t = setup([upload(1), upload(2), upload(3)]);
    t.at(new Date(start.getTime() + 20_000));
    expect(await postOverlayUploads(t.deps)).toBe(0);
    t.at(quietAfter(3));
    expect(await postOverlayUploads(t.deps)).toBe(1);
    expect(t.posts).toEqual([{ text: "📷 <@111> sent 9 screenshots with the overlay.", pictures: 9 }]);
    expect(t.ranks.waiting().map((w) => [w.uploadId, w.messageId])).toEqual([
      ["ovl-pc-0001", "m1"],
      ["ovl-pc-0002", "m1"],
      ["ovl-pc-0003", "m1"],
    ]);
    expect(await postOverlayUploads(t.deps)).toBe(0);
    expect(t.posts).toHaveLength(1);
  });

  it("asks only for uploads since Carlos first watched, also after a restart", async () => {
    const t = setup([]);
    await postOverlayUploads(t.deps);
    t.at(new Date(start.getTime() + 3_600_000));
    await postOverlayUploads({ ...t.deps, store: new OverlayStore(t.db) });
    expect(t.asked).toEqual([start, start]);
  });

  it("posts a long queue a few posts at a time", async () => {
    const n = OVERLAY_POSTS_PER_ROUND + 2;
    const t = setup(Array.from({ length: n }, (_, i) => upload(i + 1, 10)));
    t.at(quietAfter(n));
    expect(await postOverlayUploads(t.deps)).toBe(OVERLAY_POSTS_PER_ROUND);
    expect(await postOverlayUploads(t.deps)).toBe(2);
  });

  it("tries a post again next round when a picture cannot be fetched", async () => {
    const t = setup([upload(1)]);
    t.at(quietAfter(1));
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
    expect(overlayPostText("Beta", 1, undefined)).toBe("📷 **Beta** sent a screenshot with the overlay.");
  });

  it("says when the screenshots came from the website", () => {
    expect(overlayPostText("Beta", 2, "222", "web")).toBe("📷 <@222> sent 2 screenshots on the website.");
  });
});
