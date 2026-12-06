import { describe, expect, it } from "vitest";
import type { RecorderUpload } from "../sheet/sheet.js";
import { openMemoryDatabase } from "../storage/link-store.js";
import { RecorderStore } from "../storage/recorder-store.js";
import { RankStore } from "../storage/rank-store.js";
import { RECORDER_POSTS_PER_ROUND, RECORDER_QUIET_MS, recorderGroups, recorderPostText, postRecorderUploads } from "./recorder-posts.js";

const start = new Date("2026-11-29T20:00:00Z");
/** Upload `n`, `n` seconds after the start. */
const upload = (n: number, count = 3, member = "Alpha", via: RecorderUpload["via"] = "recorder"): RecorderUpload => ({
  uploadId: `lap-pc-${String(n).padStart(4, "0")}`,
  member,
  at: new Date(start.getTime() + n * 1000),
  count,
  via,
});
const ids = (groups: RecorderUpload[][]) => groups.map((g) => g.map((u) => u.uploadId.slice(-2)));
const quietAfter = (n: number) => new Date(start.getTime() + n * 1000 + RECORDER_QUIET_MS);

function setup(uploads: RecorderUpload[]) {
  const db = openMemoryDatabase();
  const store = new RecorderStore(db);
  store.since(start); // Carlos started watching before these uploads
  const ranks = new RankStore(db);
  const asked: Date[] = [];
  const posts: { text: string; pictures: number; users?: readonly string[] }[] = [];
  let now = start;
  const deps = {
    sheet: {
      recorderUploads: async (since: Date) => {
        asked.push(since);
        return uploads.filter((u) => u.at > since);
      },
      recorderPicture: async (_id: string, i: number) => new Uint8Array([0xff, 0xd8, i]),
    },
    store,
    ranks,
    discordOf: (m: string) => (m === "Alpha" ? "111" : undefined),
    post: async (text: string, pictures: readonly Uint8Array[], users: readonly string[]) => {
      posts.push({ text, pictures: pictures.length, ...(users.length ? { users } : {}) });
      return { channelId: "upload", messageId: `m${posts.length}` };
    },
    now: () => now,
  };
  return { db, deps, store, ranks, asked, posts, at: (t: Date) => (now = t) };
}

describe("recorderGroups", () => {
  it("packs a member's uploads into posts of up to 10 pictures, never splitting one", () => {
    const groups = recorderGroups([upload(1), upload(2), upload(3), upload(4, 2), upload(5, 4)], quietAfter(5));
    expect(ids(groups)).toEqual([["01", "02", "03"], ["04", "05"]]);
  });

  it("holds a member's last post that is not full until they were quiet for a while", () => {
    const list = [upload(1, 10), upload(2), upload(3)];
    expect(ids(recorderGroups(list, new Date(start.getTime() + 10_000)))).toEqual([["01"]]);
    expect(ids(recorderGroups(list, quietAfter(3)))).toEqual([["01"], ["02", "03"]]);
  });

  it("keeps LAP Recorder's and the website's uploads of a member in posts of their own", () => {
    const groups = recorderGroups([upload(1, 2), upload(2, 2, "Alpha", "web"), upload(3, 2)], quietAfter(3));
    expect(ids(groups)).toEqual([["01", "03"], ["02"]]);
  });

  it("keeps members apart, the oldest post first", () => {
    const groups = recorderGroups([upload(1, 2, "Beta"), upload(2, 2), upload(3, 2, "Beta")], quietAfter(3));
    expect(ids(groups)).toEqual([["01", "03"], ["02"]]);
  });
});

describe("postRecorderUploads", () => {
  it("posts one burst as one post, once, and every upload waits for its rank on it", async () => {
    const t = setup([upload(1), upload(2), upload(3)]);
    t.at(new Date(start.getTime() + 20_000));
    expect(await postRecorderUploads(t.deps)).toBe(0);
    t.at(quietAfter(3));
    expect(await postRecorderUploads(t.deps)).toBe(1);
    expect(t.posts).toEqual([{ text: "📷 **Alpha** (<@111>) sent 9 screenshots with LAP Recorder.", pictures: 9, users: ["111"] }]);
    expect(t.ranks.waiting().map((w) => [w.uploadId, w.messageId])).toEqual([
      ["lap-pc-0001", "m1"],
      ["lap-pc-0002", "m1"],
      ["lap-pc-0003", "m1"],
    ]);
    expect(await postRecorderUploads(t.deps)).toBe(0);
    expect(t.posts).toHaveLength(1);
  });

  it("asks only for uploads since Carlos first watched, also after a restart", async () => {
    const t = setup([]);
    await postRecorderUploads(t.deps);
    t.at(new Date(start.getTime() + 3_600_000));
    await postRecorderUploads({ ...t.deps, store: new RecorderStore(t.db) });
    expect(t.asked).toEqual([start, start]);
  });

  it("posts a long queue a few posts at a time", async () => {
    const n = RECORDER_POSTS_PER_ROUND + 2;
    const t = setup(Array.from({ length: n }, (_, i) => upload(i + 1, 10)));
    t.at(quietAfter(n));
    expect(await postRecorderUploads(t.deps)).toBe(RECORDER_POSTS_PER_ROUND);
    expect(await postRecorderUploads(t.deps)).toBe(2);
  });

  it("tries a post again next round when a picture cannot be fetched", async () => {
    const t = setup([upload(1)]);
    t.at(quietAfter(1));
    let fail = true;
    const sheet = {
      ...t.deps.sheet,
      recorderPicture: async (id: string, i: number) => {
        if (fail) throw new Error("busy");
        return t.deps.sheet.recorderPicture(id, i);
      },
    };
    await expect(postRecorderUploads({ ...t.deps, sheet })).rejects.toThrow("busy");
    fail = false;
    expect(await postRecorderUploads({ ...t.deps, sheet })).toBe(1);
  });
});

describe("recorderPostText", () => {
  it("names a member without a linked account in bold", () => {
    expect(recorderPostText("Beta", 1, undefined)).toBe("📷 **Beta** sent a screenshot with LAP Recorder.");
  });

  it("says when the screenshots came from the website", () => {
    expect(recorderPostText("Beta", 2, "222", "web")).toBe("📷 **Beta** (<@222>) sent 2 screenshots on the website.");
  });
});

describe("RecorderStore", () => {
  it("takes over the overlay's tables with what they hold", () => {
    const db = openMemoryDatabase();
    db.exec(`CREATE TABLE overlay_posts (upload_id TEXT PRIMARY KEY, message_id TEXT NOT NULL, posted_at TEXT NOT NULL) STRICT;
      CREATE TABLE overlay_watch (id INTEGER PRIMARY KEY CHECK (id = 1), since TEXT NOT NULL) STRICT;
      INSERT INTO overlay_posts VALUES ('lap-pc-1', 'm1', '2026-12-04T10:00:00.000Z');
      INSERT INTO overlay_watch VALUES (1, '2026-12-01T00:00:00.000Z');`);
    const store = new RecorderStore(db);
    expect(store.posted("lap-pc-1")).toBe(true);
    expect(store.since(new Date("2026-12-04T12:00:00Z")).toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });
});
