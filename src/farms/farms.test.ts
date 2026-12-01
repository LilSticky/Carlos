import { describe, expect, it } from "vitest";
import { farmCard, farmOptions, farmsText, readFarmList, readHit, readRetrace, short, type Farm, type FarmList } from "./farms.js";

const luzia: Farm = {
  key: "330|luzia1",
  player: "Luzia1",
  kingdom: "330",
  location: "X:749 Y:920",
  seen: "scout 2026-11-19 19:03",
  status: "Ready",
  grain: 144_000_000,
  timber: 102_000_000,
  herb: 114_000_000,
  total: 360_000_000,
  power: 12_300_000,
  hits: 0,
  by: "",
  readyAt: null,
  note: "",
  reservedBy: "",
  reservedUntil: null,
};
const kharap: Farm = { ...luzia, key: "330|kharap", player: "kharap", total: 207_000_000, status: "Cooldown", readyAt: "2026-11-25 04:00", by: "Ali", hits: 1 };
const gone: Farm = { ...luzia, key: "330|gone", player: "Gone1", status: "Gone" };
const held: Farm = { ...luzia, key: "330|held", player: "Held1", status: "Reserved", reservedBy: "Bea", reservedUntil: "2026-11-25 04:15" };
// richest in timber, poorer in grain and herb than Luzia1
const woody: Farm = { ...luzia, key: "330|woody", player: "Woody", grain: 10_000_000, timber: 300_000_000, herb: null };
const list: FarmList = { farms: [luzia, kharap, gone], cooldownHours: 8, reserveMinutes: 15 };

describe("short", () => {
  it("keeps the game's units", () => {
    expect(short(144_000_000)).toBe("144M");
    expect(short(8_300_000)).toBe("8.3M");
    expect(short(14_900)).toBe("15K");
    expect(short(1_250_000_000)).toBe("1.3B");
    expect(short(950)).toBe("950");
  });
});

describe("reading the sheet's answers", () => {
  it("reads the list, a hit and a retrace", () => {
    expect(readFarmList(list)).toEqual(list);
    // a sheet without reservations yet
    const { reservedBy: _b, reservedUntil: _u, ...old } = luzia;
    expect(readFarmList({ farms: [old], cooldownHours: 8 })).toEqual({ farms: [luzia], cooldownHours: 8, reserveMinutes: 15 });
    expect(readHit({ farm: kharap })).toEqual(kharap);
    expect(readRetrace({ farm: luzia, outcome: "moved", text: "moved" })?.outcome).toBe("moved");
  });
  it("refuses answers it cannot read", () => {
    expect(readFarmList({ farms: [{ player: "x" }], cooldownHours: 8 })).toBeUndefined();
    expect(readFarmList([luzia])).toBeUndefined();
    expect(readRetrace({ farm: luzia, outcome: "lost", text: "" })).toBeUndefined();
  });
});

const of = (...farms: Farm[]): FarmList => ({ farms, cooldownHours: 8, reserveMinutes: 15 });

describe("farmsText", () => {
  it("lists the richest ready farms per resource, with the resources split and no total", () => {
    const text = farmsText(of(luzia, woody, held, kharap, gone));
    expect(text).toContain("2 ready, 1 reserved, 1 on cooldown, 1 gone or tagged");
    expect(text).toContain("rests a farm for 8 h");
    expect(text).toContain("**Most grain**\n1. **Luzia1** grain 144M · timber 102M · herb 114M · power 12.3M\n   #330 X:749 Y:920 · scout 2026-11-19 19:03\n2. **Woody**");
    expect(text).toContain("**Most timber**\n1. **Woody** grain 10M · timber 300M · power 12.3M");
    expect(text).toContain("**Most herb**\n1. **Luzia1**");
    expect(text).not.toMatch(/Most herb[^*]*\*\*Woody/);
    expect(text).not.toContain("360M");
    expect(text).toContain("**Reserved**: Held1 by Bea until 04:15");
    expect(text).toContain("**On cooldown**: kharap until 04:00 (Ali)");
    expect(text).not.toContain("Gone1");
    expect(text).toContain("reserved for you for 15 minutes");
  });
  it("shows the first ones per resource", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ ...luzia, key: `k${i}`, player: `P${i}`, grain: 100 - i }));
    const text = farmsText(of(...many), 4);
    expect(text).toContain("4. **P3**");
    expect(text).not.toContain("**P4**");
  });
  it("names only a few farms on hold and counts the rest", () => {
    const cooling = Array.from({ length: 7 }, (_, i) => ({ ...kharap, key: `c${i}`, player: `C${i}` }));
    expect(farmsText(of(...cooling))).toContain("C4 until 04:00 (Ali) and 2 more");
  });
  it("says why the list is empty", () => {
    expect(farmsText(of())).toContain("scout reports");
    expect(farmsText(of(gone))).toContain("1 gone");
  });
});

describe("farmOptions", () => {
  it("offers the ready farms with the most of one resource, at most 25", () => {
    expect(farmOptions(of(luzia, woody, held, kharap), "timber")).toEqual([
      { label: "Woody · timber 300M", value: "330|woody", description: "grain 10M · timber 300M · #330 X:749 Y:920" },
      { label: "Luzia1 · timber 102M", value: "330|luzia1", description: "grain 144M · timber 102M · herb 114M · #330 X:749 Y:920" },
    ]);
    expect(farmOptions(of(luzia, woody), "herb").map((o) => o.value)).toEqual(["330|luzia1"]);
    const many = Array.from({ length: 30 }, (_, i) => ({ ...luzia, key: `k${i}` }));
    expect(farmOptions(of(...many), "grain")).toHaveLength(25);
  });

  it("offers each key once, since Discord refuses repeated option values", () => {
    const twice = farmOptions(of(luzia, { ...luzia, total: 1 }), "grain");
    expect(twice.map((o) => o.value)).toEqual(["330|luzia1"]);
  });
});

describe("farmCard", () => {
  it("says where to go and how long it rests", () => {
    const text = farmCard(kharap, "You hit **kharap**.");
    expect(text).toContain("**kharap** at **#330 X:749 Y:920**");
    expect(text).toContain("On cooldown until 2026-11-25 04:00 server time, hit by Ali.");
    expect(text).toContain("Gone? Retrace");
  });
  it("says whose a reserved farm is and to press Hit, with the resources split", () => {
    const text = farmCard(held, "x");
    expect(text).toContain("grain 144M · timber 102M · herb 114M · power 12.3M");
    expect(text).not.toContain("360M");
    expect(text).toContain("Reserved for Bea until 2026-11-25 04:15 server time. Press **Hit** when you attack.");
  });
  it("drops the retrace hint for a player now in an alliance", () => {
    expect(farmCard({ ...luzia, status: "Tagged", note: "[ABC]" }, "x")).toContain("Marked Tagged [ABC].");
    expect(farmCard({ ...luzia, status: "Tagged", note: "[ABC]" }, "x")).not.toContain("Retrace");
  });
});
