import { describe, expect, it } from "vitest";
import { SheetError } from "../sheet/sheet.js";
import { connectCode, CONNECT_PREFIX, recorderKey, type RecorderDeps } from "./recorder.js";

const KEY = "ab".repeat(16);
const URL = "https://script.google.com/macros/s/AKfy-members/exec";

function deps(over: Partial<RecorderDeps> = {}): RecorderDeps & { calls: unknown[][] } {
  const calls: unknown[][] = [];
  return {
    calls,
    memberOf: (id) => (id === "1" ? "Alpha" : undefined),
    callSheet: async (sheet, action, args) => {
      calls.push([sheet, action, args]);
      return action === "recorderKey" ? { key: KEY, member: "Alpha" } : { revoked: true, member: "Alpha" };
    },
    membersUrl: URL,
    ...over,
  };
}

describe("recorderKey", () => {
  it("asks Alliance Members for a key for the linked member and packs it with the link", async () => {
    const d = deps();
    const out = await recorderKey("1", false, d);
    expect(d.calls).toEqual([["members", "recorderKey", { name: "Alpha" }]]);
    expect(out).toEqual({ kind: "key", member: "Alpha", code: connectCode(URL, KEY) });
    const code = (out as { code: string }).code;
    expect(code.startsWith(CONNECT_PREFIX)).toBe(true);
    expect(JSON.parse(Buffer.from(code.slice(CONNECT_PREFIX.length), "base64url").toString("utf8"))).toEqual({ url: URL, key: KEY });
  });

  it("takes the web-app door's key (24 random bytes as base64url)", async () => {
    const doorKey = Buffer.alloc(24, 7).toString("base64url");
    const door = "https://web.example/door/members";
    const d = deps({ callSheet: async () => ({ key: doorKey, member: "Alpha" }), membersUrl: door });
    expect(await recorderKey("1", false, d)).toEqual({ kind: "key", member: "Alpha", code: connectCode(door, doorKey) });
  });

  it("turns the key off", async () => {
    const d = deps();
    expect(await recorderKey("1", true, d)).toEqual({ kind: "revoked", member: "Alpha", had: true });
    expect(d.calls).toEqual([["members", "recorderRevoke", { name: "Alpha" }]]);
  });

  it("asks who you are before anything goes to the sheet", async () => {
    const d = deps();
    expect(await recorderKey("2", false, d)).toEqual({ kind: "who" });
    expect(d.calls).toEqual([]);
  });

  it("passes the sheet's own refusal on and refuses an answer it cannot read", async () => {
    const refused = deps({ callSheet: async () => { throw new SheetError("Alpha is not on the member list."); } });
    expect(await recorderKey("1", false, refused)).toEqual({ kind: "failed", error: "Alpha is not on the member list." });
    const odd = deps({ callSheet: async () => ({ key: "nope", member: "Alpha" }) });
    expect(await recorderKey("1", false, odd)).toEqual({ kind: "failed", error: "The alliance sheet sent an answer Carlos cannot read." });
  });
});
