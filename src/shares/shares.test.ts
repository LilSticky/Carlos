import { describe, expect, it } from "vitest";
import { readNewShares, shareEmbed, webOrigin } from "./shares.js";

describe("shared squads", () => {
  it("reads the web-app's newShares answer and drops what it cannot use", () => {
    expect(readNewShares({ ok: true })).toBeNull();
    expect(
      readNewShares([
        { id: 3, sharer: "Alpha", created: "2026-12-04T12:00:00Z", power: 15_200_000, purpose: "Demon King", question: "Zoya first?", heroes: ["Shadow", "Zoya"], path: "/#/shares?3" },
        { id: 0, path: "/#/shares?0" },
        { id: 4, path: "https://elsewhere" },
      ]),
    ).toEqual([
      { id: 3, sharer: "Alpha", created: "2026-12-04T12:00:00Z", power: 15_200_000, purpose: "Demon King", question: "Zoya first?", heroes: ["Shadow", "Zoya"], path: "/#/shares?3" },
    ]);
  });

  it("finds the web-app's address only behind its members door", () => {
    expect(webOrigin("https://example.test/door/members")).toBe("https://example.test");
    expect(webOrigin("https://script.google.com/macros/s/abc/exec")).toBeNull();
  });

  it("makes a card with the question, heroes, battle power and the link", () => {
    const e = shareEmbed(
      { id: 3, sharer: "Alpha", created: "", power: 15_200_000, purpose: "Demon King", question: "Zoya first?", heroes: ["Shadow", "Zoya"], path: "/#/shares?3" },
      "https://example.test",
    );
    expect(e.title).toBe("Alpha asks about a squad (Demon King)");
    expect(e.url).toBe("https://example.test/#/shares?3");
    expect(e.description).toContain("> Zoya first?");
    expect(e.description).toContain("**Heroes:** Shadow, Zoya");
    expect(e.description).toContain("**Battle power:** 15.2M");
    expect(e.description).toContain("[Open the squad and answer](https://example.test/#/shares?3)");
  });

  it("leaves out what the member did not give", () => {
    const e = shareEmbed({ id: 1, sharer: "Bravo", created: "", power: null, purpose: "", question: "", heroes: [], path: "/#/shares?1" }, "https://x.test");
    expect(e.title).toBe("Bravo asks about a squad");
    expect(e.description).toBe("[Open the squad and answer](https://x.test/#/shares?1)");
  });
});
