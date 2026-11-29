import { describe, expect, it } from "vitest";
import { byOpponent, gearEvidence, optimizeFields, optimizeGear, pieceScore, type GearPiece } from "./gear.js";

const piece = (x: Partial<GearPiece> & Pick<GearPiece, "hero" | "slot" | "rarity">): GearPiece => ({ now: "PvP, PvE", ...x });

describe("gear scores", () => {
  it("puts a Lv.30 SSR piece before a stronger UR piece against monsters, not against players", () => {
    const ur = piece({ hero: "A", slot: "Gloves", rarity: "UR", level: 45, stars: 2 });
    const ssr = piece({ hero: "A", slot: "Gloves", rarity: "SSR", level: 30 });
    expect(pieceScore(ssr, "PvE")).toBeGreaterThan(pieceScore(ur, "PvE"));
    expect(pieceScore(ur, "PvP")).toBeGreaterThan(pieceScore(ssr, "PvP"));
  });

  it("reads the fights per opponent", () => {
    expect([...byOpponent("Demon King Blight=3x1200000000; Players=2x5000000")]).toEqual([
      ["Demon King Blight", { fights: 3, damage: 1200000000 }],
      ["Players", { fights: 2, damage: 5000000 }],
    ]);
  });
});

describe("optimizing gear", () => {
  const pieces = [
    piece({ hero: "Annie", role: "Carry", slot: "Gloves", rarity: "UR", level: 45, stars: 2, now: "PvP" }),
    piece({ hero: "Annie", role: "Carry", slot: "Gloves", rarity: "SSR", level: 30, now: "PvE" }),
    piece({ hero: "Arthur", role: "Tank", slot: "Gloves", rarity: "UR", level: 20, now: "PvP, PvE" }),
    piece({ hero: "Arthur", role: "Tank", slot: "Armor", rarity: "UR", level: 40, now: "PvP, PvE" }),
    piece({ hero: "Annie", role: "Carry", slot: "Armor", rarity: "UR", level: 44, stars: 1, now: "PvP, PvE" }),
  ];
  const squad = ["Annie", "Arthur"];

  it("gives the carry the SSR gloves against monsters and the UR gloves against players", () => {
    expect(optimizeGear(pieces, squad, "PvE").slots.get("Gloves")?.map((m) => [m.hero, m.piece?.rarity, m.from])).toEqual([
      ["Annie", "SSR", undefined],
      ["Arthur", "UR", "Annie"], // the UR gloves Annie wears against players are better than Arthur's Lv.20 pair
    ]);
    expect(optimizeGear(pieces, squad, "PvP").slots.get("Gloves")?.map((m) => [m.hero, m.piece?.rarity, m.piece?.level])).toEqual([
      ["Annie", "UR", 45],
      ["Arthur", "UR", 20],
    ]);
  });

  it("gives the best armor to the tank first", () => {
    expect(optimizeGear(pieces, squad, "PvP").slots.get("Armor")?.map((m) => [m.hero, m.piece?.level, m.from])).toEqual([
      ["Arthur", 44, "Annie"],
      ["Annie", 40, "Arthur"],
    ]);
  });

  it("lets what the reports showed win over the rule of thumb", () => {
    const shown = [
      piece({ hero: "Annie", role: "Carry", slot: "Sword", rarity: "UR", level: 50, now: "PvP", byOpponent: "Players=2x9000000" }),
      piece({ hero: "Annie", role: "Carry", slot: "Sword", rarity: "UR", level: 40, now: "PvE", byOpponent: "Players=1x12000000" }),
    ];
    const ev = gearEvidence(shown, "PvP");
    expect(ev.map((e) => e.better.level)).toEqual([40]);
    expect(ev[0]?.text).toBe("Annie dealt 33% more against Players with sword UR Lv 40 than with UR Lv 50 (1 and 2 fights, 12M and 9M on average).");
    expect(optimizeGear(shown, ["Annie"], "PvP").slots.get("Sword")?.[0]?.piece?.level).toBe(40);
    // against monsters there is nothing to compare
    expect(gearEvidence(shown, "PvE")).toEqual([]);
  });

  it("never compares supports", () => {
    const sup = [
      piece({ hero: "Harper", role: "Support", slot: "Sword", rarity: "UR", level: 40, byOpponent: "Players=1x9000000", taken: 5 }),
      piece({ hero: "Harper", role: "Support", slot: "Sword", rarity: "UR", level: 30, byOpponent: "Players=1x1000000", taken: 50 }),
    ];
    expect(gearEvidence(sup, "PvP")).toEqual([]);
  });

  it("writes one field per slot, saying who keeps and who gets a piece", () => {
    const f = optimizeFields(pieces, squad, "PvE");
    expect(f.find((x) => x.name === "Gloves")?.value).toBe("**Annie** (Carry): SSR Lv 30 · keep\n**Arthur** (Tank): UR Lv 45 2★ · from Annie");
    expect(f.find((x) => x.name === "Sword")?.value).toBe("**Annie** (Carry): no other piece known\n**Arthur** (Tank): no other piece known");
  });
});
