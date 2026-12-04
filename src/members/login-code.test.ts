import { describe, expect, it } from "vitest";
import { SheetError } from "../sheet/sheet.js";
import { loginCodeText } from "../discord/texts.js";
import { loginCode, websiteOf, type LoginCodeDeps } from "./login-code.js";

const DOOR = "https://web.example/door/members";
const CODE = "ABCD-EFGH-JKLM-NPQR";

function deps(over: Partial<LoginCodeDeps> = {}): LoginCodeDeps & { calls: unknown[][] } {
  const calls: unknown[][] = [];
  return {
    calls,
    memberOf: (id) => (id === "1" ? "Alpha" : undefined),
    callSheet: async (sheet, action, args) => {
      calls.push([sheet, action, args]);
      return { code: CODE, member: "Bravo" };
    },
    membersUrl: DOOR,
    ...over,
  };
}

describe("websiteOf", () => {
  it("is the origin of the web-app's members door, and nothing for a sheet", () => {
    expect(websiteOf(DOOR)).toBe("https://web.example");
    expect(websiteOf("https://web.example:8443/door/members")).toBe("https://web.example:8443");
    expect(websiteOf("https://web.example/door/duel")).toBeUndefined();
    expect(websiteOf("https://script.google.com/macros/s/x/exec")).toBeUndefined();
    expect(websiteOf(undefined)).toBeUndefined();
  });
});

describe("loginCode", () => {
  it("asks the web-app for a code, naming the officer for its audit", async () => {
    const d = deps();
    expect(await loginCode("1", "bravo", d)).toEqual({ kind: "code", member: "Bravo", code: CODE, site: "https://web.example" });
    expect(d.calls).toEqual([["members", "loginCode", { name: "bravo", by: "Alpha" }]]);
  });

  it("still asks when the officer has no /iam link", async () => {
    const d = deps();
    await loginCode("9", "Bravo", d);
    expect(d.calls).toEqual([["members", "loginCode", { name: "Bravo" }]]);
  });

  it("says when Alliance Members is still a sheet, without asking it", async () => {
    const d = deps({ membersUrl: "https://script.google.com/macros/s/x/exec" });
    expect((await loginCode("1", "Bravo", d)).kind).toBe("failed");
    expect(d.calls).toEqual([]);
  });

  it("passes the web-app's refusal on, and refuses an answer it cannot read", async () => {
    const refused = deps({
      callSheet: async () => {
        throw new SheetError("Nobody is not on the member list.");
      },
    });
    expect(await loginCode("1", "Nobody", refused)).toEqual({ kind: "failed", error: "Nobody is not on the member list." });
    const odd = deps({ callSheet: async () => ({ code: "short", member: "Bravo" }) });
    expect(await loginCode("1", "Bravo", odd)).toEqual({ kind: "failed", error: "The web-app sent an answer Carlos cannot read." });
  });
});

describe("loginCodeText", () => {
  it("puts the code and the website into the mail to copy", () => {
    const text = loginCodeText({ kind: "code", member: "Bravo", code: CODE, site: "https://web.example" });
    expect(text).toContain("```\nYour login code for the alliance website: ABCD-EFGH-JKLM-NPQR\nOpen https://web.example,");
    expect(text).toContain("Bravo had before no longer works");
  });
});
