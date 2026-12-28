import type { Client } from "discord.js";
import { describe, expect, it, vi } from "vitest";
import { openMemoryDatabase } from "../storage/link-store.js";
import { RoleStore } from "../storage/role-store.js";
import { MANY_GONE_WAIT_MS, RoleKeeper, type RoleMode } from "./role-keeper.js";

/** A server with the four roles; `has` is who holds which role, by role name. */
function server(has: Record<string, string[]>, mode: RoleMode = "on", editable = true) {
  const roles = new Map(["R5", "R4", "Member", "Guest"].map((n) => [n, { id: n, name: n, editable }]));
  const member = (id: string) => {
    const cache = { keys: () => has[id]![Symbol.iterator](), has: (r: string) => has[id]!.includes(r) };
    return {
      id,
      displayName: `user ${id}`,
      user: { bot: false },
      roles: {
        cache,
        add: async (r: string[]) => void has[id]!.push(...r),
        remove: async (r: string[]) => void (has[id] = has[id]!.filter((x) => !r.includes(x))),
      },
    };
  };
  const guild = {
    roles: { fetch: async () => roles },
    members: {
      fetch: async ({ user }: { user: string | string[] }) =>
        Array.isArray(user) ? new Map(user.filter((id) => has[id]).map((id) => [id, member(id)])) : member(user),
    },
  };
  const links = new Map<string, string>();
  const whoIs = vi.fn(async (): Promise<unknown> => ({ member: null }));
  const log = vi.fn();
  let now = new Date("2026-12-26T12:00:00Z");
  const keeper = new RoleKeeper({
    mode,
    guildId: "1",
    given: {},
    callSheet: whoIs,
    store: new RoleStore(openMemoryDatabase()),
    memberOf: (id) => links.get(id),
    now: () => now,
    log,
  });
  keeper.attach({ isReady: () => true, guilds: { fetch: async () => guild } } as unknown as Client);
  return { keeper, has, links, whoIs, log, later: (ms: number) => void (now = new Date(now.getTime() + ms)) };
}
const link = (discordId: string, rank?: string) => ({ discordId, member: `Player ${discordId}`, ...(rank ? { rank } : {}) });

describe("RoleKeeper.sync", () => {
  it("copies promotions, demotions and new members, and leaves R5 alone", async () => {
    const s = server({ a: ["Member"], b: ["Member", "R4"], c: ["Guest"], d: ["Member"], e: ["R5"] });
    await s.keeper.sync([link("a", "R4"), link("b", "R3"), link("c", "R1"), link("d", "R5"), link("e", "R4"), link("away", "R1")]);
    expect(s.has).toEqual({ a: ["Member", "R4"], b: ["Member"], c: ["Member"], d: ["Member"], e: ["R5"] });
  });

  it("makes a member who left the alliance a Guest, but nobody who never linked", async () => {
    const s = server({ a: ["Member"], b: ["Member", "R4"], stranger: ["Member"] });
    await s.keeper.sync([link("a", "R1"), link("b", "R4")]);
    await s.keeper.sync([link("a", "R1")]);
    expect(s.has).toEqual({ a: ["Member"], b: ["Guest"], stranger: ["Member"] });
    // an officer gives the former member another role by hand: Carlos is done with them
    s.has.b = ["Member"];
    await s.keeper.sync([link("a", "R1")]);
    expect(s.has.b).toEqual(["Member"]);
  });

  it("keeps the role of a fresh link the web-app does not have yet", async () => {
    const s = server({ a: ["Member"], b: ["Member"] });
    await s.keeper.sync([link("a", "R1"), link("b", "R1")]);
    s.links.set("b", "Player b");
    await s.keeper.sync([link("a", "R1")]);
    expect(s.has.b).toEqual(["Member"]);
  });

  it("waits a day when many are gone at once, and changes nothing without ranks or links", async () => {
    const many = Array.from({ length: 12 }, (_, i) => `m${i}`);
    const s = server(Object.fromEntries(["a", ...many].map((id) => [id, ["Member"]])));
    await s.keeper.sync([link("a", "R1"), ...many.map((id) => link(id, "R1"))]);
    await s.keeper.sync([]);
    await s.keeper.sync([link("a")]);
    await s.keeper.sync([link("a", "R1")]);
    expect(s.has.m0).toEqual(["Member"]);
    s.later(MANY_GONE_WAIT_MS);
    await s.keeper.sync([link("a", "R1")]);
    expect(many.every((id) => s.has[id]![0] === "Guest")).toBe(true);
  });

  it("only logs in the preview, each change once", async () => {
    const s = server({ a: ["Member"] }, "preview");
    await s.keeper.sync([link("a", "R4")]);
    await s.keeper.sync([link("a", "R4")]);
    expect(s.has.a).toEqual(["Member"]);
    expect(s.log.mock.calls).toEqual([
      ["Roles: 1 linked members, 1 of them on the server: 1 R4, 0 Member, 0 R5 (left alone); 0 left the alliance."],
      ["Roles: preview, not changed: Player a (a): +R4"],
    ]);
  });

  it("says once when Carlos may not give the roles, and changes nothing", async () => {
    const s = server({ a: ["Member"] }, "on", false);
    await s.keeper.sync([link("a", "R4")]);
    await s.keeper.sync([link("a", "R4")]);
    expect(s.has.a).toEqual(["Member"]);
    expect(s.log).toHaveBeenCalledTimes(1);
    expect(s.log.mock.calls[0]![0]).toContain("Manage Roles");
  });
});

describe("RoleKeeper.trusted", () => {
  it("trusts whoever has the Member, R4 or R5 role, and nobody it cannot check", async () => {
    const s = server({ a: ["Member"], b: ["R4"], c: ["R5"], d: ["Guest"], e: [] });
    expect(await Promise.all(["a", "b", "c", "d", "e", "gone"].map((id) => s.keeper.trusted(id)))).toEqual([true, true, true, false, false, false]);
  });
});

describe("RoleKeeper.one", () => {
  it("gives a newcomer Guest, also while the website does not answer", async () => {
    const s = server({ a: [], b: [] });
    expect(await s.keeper.one("a", true)).toBe("Guest");
    s.whoIs.mockRejectedValue(new Error("down"));
    expect(await s.keeper.one("b", true)).toBe("Guest");
  });

  it("gives a freshly linked member the role of their rank, and leaves an R5 alone", async () => {
    const s = server({ a: ["Guest"], b: ["Guest"] });
    s.whoIs.mockResolvedValue({ member: "Alpha", rank: "R2" });
    expect(await s.keeper.one("a")).toBe("Member");
    expect(s.has.a).toEqual(["Member"]);
    s.whoIs.mockResolvedValue({ member: "Bravo", rank: "R5" });
    expect(await s.keeper.one("b")).toBeUndefined();
    expect(s.has.b).toEqual(["Guest"]);
  });

  it("takes nothing from a linked member when the website does not answer", async () => {
    const s = server({ a: ["Member"] });
    s.links.set("a", "Alpha");
    s.whoIs.mockRejectedValue(new Error("down"));
    expect(await s.keeper.one("a", true)).toBeUndefined();
    expect(s.has.a).toEqual(["Member"]);
  });
});
