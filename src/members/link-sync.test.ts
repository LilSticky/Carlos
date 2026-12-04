import { describe, expect, it } from "vitest";
import { LinkStore, openMemoryDatabase } from "../storage/link-store.js";
import { readWebLinks, syncLinks } from "./link-sync.js";

const at = new Date("2026-12-04T10:00:00Z");
const later = new Date("2026-12-04T12:00:00Z");

describe("syncLinks", () => {
  it("brings back a link Carlos lost", () => {
    const links = new LinkStore(openMemoryDatabase());
    links.link("1", "Alpha", at);
    const result = syncLinks([{ discordId: "1", member: "Alpha" }, { discordId: "2", member: "Bravo" }], links, at);
    expect(result).toEqual({ restored: ["Bravo"], dropped: [], resend: [] });
    expect(links.memberOf("2")).toBe("Bravo");
  });

  it("follows the web-app when a name moved to another account", () => {
    const links = new LinkStore(openMemoryDatabase());
    links.link("1", "Alpha", at);
    syncLinks([{ discordId: "2", member: "Alpha" }], links, at);
    expect(links.memberOf("1")).toBeUndefined();
    expect(links.memberOf("2")).toBe("Alpha");
  });

  it("forgets a link the web-app no longer has", () => {
    const links = new LinkStore(openMemoryDatabase());
    links.link("1", "Alpha", at);
    links.link("3", "Charlie", at);
    expect(syncLinks([{ discordId: "1", member: "Alpha" }], links, later)).toEqual({ restored: [], dropped: ["Charlie"], resend: [] });
    expect(links.memberOf("3")).toBeUndefined();
  });

  it("sends a fresh link the web-app lacks again instead of forgetting it", () => {
    const links = new LinkStore(openMemoryDatabase());
    links.link("1", "Alpha", at);
    links.link("3", "Charlie", at);
    expect(syncLinks([{ discordId: "1", member: "Alpha" }], links, at)).toEqual({
      restored: [],
      dropped: [],
      resend: [{ discordId: "3", member: "Charlie" }],
    });
    expect(links.memberOf("3")).toBe("Charlie");
  });

  it("never wipes Carlos's links on an empty list", () => {
    const links = new LinkStore(openMemoryDatabase());
    links.link("1", "Alpha", at);
    expect(syncLinks([], links, at)).toEqual({ restored: [], dropped: [], resend: [] });
    expect(links.memberOf("1")).toBe("Alpha");
  });
});

describe("readWebLinks", () => {
  it("keeps well-formed links and refuses an answer without a list", () => {
    expect(readWebLinks({ links: [{ discordId: "1", member: "Alpha" }, { discordId: 2 }, null] })).toEqual([
      { discordId: "1", member: "Alpha" },
    ]);
    expect(() => readWebLinks({})).toThrow();
  });
});
