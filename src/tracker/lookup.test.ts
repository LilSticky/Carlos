import { describe, expect, it } from "vitest";
import { readCard, type CardAnswer } from "../cards/card.js";
import type { Person } from "../cards/people.js";
import { mapPage, sameIntel, suggestTracker, trackerArgs, trackerButtons, trackerEmbeds, trackerFooter, updateUid } from "./lookup.js";
import type { TrackerPlayer } from "./tracker.js";

const player: TrackerPlayer = {
  uid: "123456789012",
  name: "Sam",
  kingdom: "101",
  might: 123456789,
  level: 25,
  kills: 4500000,
  vip: 12,
  likes: 300,
  language: "de",
  x: 749,
  y: 920,
  alliance: { tag: "ABC", name: "Alpha Bravo", members: 98 },
  rank: "R4",
  picture: null,
  mapUpdated: "2026-11-24 18:00",
  lastSeen: "2026-11-24 18:00",
  quota: { remaining: 812, limit: 1000 },
};

const people: Person[] = [
  { name: "Sam", member: false, kingdom: "101", alliance: "ABC", uid: "123456789012" },
  { name: "Samira", member: true, kingdom: "330", alliance: "REB", uid: "222222222222" },
  { name: "Sammy", member: false, kingdom: "330", alliance: "XYZ" },
  { name: "Bob", member: true, kingdom: "330", alliance: "REB", uid: "333333333333" },
];

describe("suggestTracker", () => {
  it("sends the uid where it is known, else the name; members first among names that start with the text", () => {
    expect(suggestTracker(people, "sam")).toEqual([
      { name: "Samira", value: "222222222222" },
      { name: "Sam  [ABC] · Kingdom #101", value: "123456789012" },
      { name: "Sammy  [XYZ] · Kingdom #330", value: "Sammy" },
    ]);
  });

  it("shows a player the sheets list twice only once", () => {
    const twice = [...people, { name: "Sam", member: false, kingdom: "101", alliance: "ABC", uid: "123456789012" }];
    expect(suggestTracker(twice, "sam").filter((c) => c.value === "123456789012")).toHaveLength(1);
  });
});

describe("trackerArgs", () => {
  it("takes a uid as it is", () => {
    expect(trackerArgs(" 123456789012 ", [])).toEqual({ uid: "123456789012" });
  });

  it("finds the uid a sheet knows for a typed name", () => {
    expect(trackerArgs("bob", people)).toEqual({ uid: "333333333333" });
  });

  it("asks by name when no sheet knows the uid, with the Kingdom when given", () => {
    expect(trackerArgs("Sammy", people)).toEqual({ name: "Sammy" });
    expect(trackerArgs("Sam", people, 202)).toEqual({ name: "Sam", kingdom: "202" });
  });

  it("asks nothing for an empty name", () => {
    expect(trackerArgs("  ", people)).toBeUndefined();
  });
});

describe("sameIntel", () => {
  const card = (name: string, kingdom?: string): CardAnswer => ({ matches: [], player: { name, member: false, kingdom } });

  it("takes the sheets' card for the same name in the same or an unknown Kingdom", () => {
    expect(sameIntel(player, card("sam", "101"))).toBe(true);
    expect(sameIntel(player, card("Sam"))).toBe(true);
  });

  it("leaves out a card about someone else", () => {
    expect(sameIntel(player, card("Samira", "101"))).toBe(false);
    expect(sameIntel(player, card("Sam", "330"))).toBe(false);
    expect(sameIntel(player, undefined)).toBe(false);
  });
});

describe("the /tracker card", () => {
  it("links the player's Kingdom map, or ours when it is unknown", () => {
    expect(mapPage("101")).toBe("https://lastasylumtracker.com/map?kid=101");
    expect(mapPage(undefined)).toBe("https://lastasylumtracker.com/map?kid=330");
  });

  it("says in the footer how to make the data current", () => {
    const text = trackerFooter(player).text;
    expect(text).toContain("2026-11-24 18:00");
    expect(text).toContain("812 requests left today");
    expect(text).toContain("Update Map on https://lastasylumtracker.com/map?kid=101");
    expect(text).toContain("then press Update");
  });

  it("has an Update button with the uid and a link to the map", () => {
    const row = trackerButtons(player);
    expect(row.components).toEqual([
      expect.objectContaining({ label: "Update", custom_id: "tracker:update:123456789012" }),
      expect.objectContaining({ label: "Kingdom #101 map", url: "https://lastasylumtracker.com/map?kid=101" }),
    ]);
    expect(updateUid("tracker:update:123456789012")).toBe("123456789012");
    expect(updateUid("tracker:update:abc")).toBeUndefined();
    expect(updateUid("retrace:1")).toBeUndefined();
  });

  it("puts the sheets' intel under the tracker card only when it is about the same player", () => {
    const intel = readCard({ matches: [], player: { name: "Sam", member: false, kingdom: "101", intel: { reports: 3, lastSeen: "2026-11-20", bestPower: 5000000 } } });
    if (!intel?.player) throw new Error("the test card must read");
    expect(trackerEmbeds(player, intel)).toHaveLength(2);
    expect(trackerEmbeds(player, { ...intel, player: { ...intel.player, name: "Bob" } })).toHaveLength(1);
    expect(trackerEmbeds(player, undefined)[0]?.footer?.text).toContain("Update Map");
  });
});
