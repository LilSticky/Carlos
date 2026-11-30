import { describe, expect, it } from "vitest";
import { byOpponent, gearFields, leadOrder, nextStar, optimizeFields, optimizeGear, pieceScore, pieceText, setEvidence, slotOrder, type GearPiece } from "./gear.js";

const piece = (x: Partial<GearPiece> & Pick<GearPiece, "hero" | "slot" | "rarity">): GearPiece => ({ now: "PvP, PvE", ...x });

describe("gear rules", () => {
  it("puts a Lv.30 SSR piece before a stronger UR piece against monsters, not against players", () => {
    const ur = piece({ hero: "A", slot: "Gloves", rarity: "UR", level: 45, stars: 2 });
    const ssr = piece({ hero: "A", slot: "Gloves", rarity: "SSR", level: 30 });
    expect(pieceScore(ssr, "PvE")).toBeGreaterThan(pieceScore(ur, "PvE"));
    expect(pieceScore(ur, "PvP")).toBeGreaterThan(pieceScore(ssr, "PvP"));
  });

  it("never shows stars on anything but UR and MR", () => {
    expect(pieceText({ rarity: "SSR", level: 30, stars: 3 })).toBe("SSR Lv 30");
    expect(pieceText({ rarity: "UR", level: 45, stars: 2 })).toBe("UR Lv 45 2★");
  });

  it("knows which slots matter for each kind of hero", () => {
    expect(slotOrder("Annie", "Carry")).toEqual(["Sword", "Gloves", "Armor", "Boots"]);
    expect(slotOrder("Arthur", "Tank")).toEqual(["Armor", "Boots", "Sword", "Gloves"]);
    expect(slotOrder("Nicole", "Support")).toEqual(["Sword", "Gloves", "Armor", "Boots"]); // raises damage
    expect(slotOrder("Bell", "Support")).toEqual(["Armor", "Boots", "Gloves", "Sword"]); // heals
  });

  it("leads with the main damage dealer, then the second, the tanks and the support", () => {
    const squad = [
      { hero: "Ulfrid", role: "Tank" }, { hero: "Billy", role: "Tank" },
      { hero: "Joker", role: "Carry" }, { hero: "Nicole", role: "Support" }, { hero: "Annie", role: "Carry" },
    ];
    expect(leadOrder(squad).map((h) => h.hero)).toEqual(["Annie", "Joker", "Ulfrid", "Billy", "Nicole"]);
  });

  it("reads the fights per opponent", () => {
    expect([...byOpponent("Demon King Blight=3x1200000000; Players=2x5000000")]).toEqual([
      ["Demon King Blight", { fights: 3, damage: 1200000000 }],
      ["Players", { fights: 2, damage: 5000000 }],
    ]);
  });
});

describe("the Gear page", () => {
  const pieces = [
    piece({ hero: "Annie", role: "Carry", slot: "Sword", rarity: "UR", level: 45, stars: 2 }),
    piece({ hero: "Annie", role: "Carry", slot: "Gloves", rarity: "UR", level: 42, stars: 1, now: "PvP", byOpponent: "Demon King Blight=2x1000000000" }),
    piece({ hero: "Annie", role: "Carry", slot: "Gloves", rarity: "SSR", level: 30, now: "PvE", byOpponent: "Demon King Blight=3x1120000000" }),
    piece({ hero: "Arthur", role: "Tank", slot: "Armor", rarity: "UR", level: 44, stars: 4 }),
    piece({ hero: "Arthur", role: "Tank", slot: "Boots", rarity: "SSR", level: 30, stars: 2 }),
  ];

  it("lists each hero with the PvP set and the pieces swapped in against monsters", () => {
    expect(gearFields(pieces, [["Annie", "Arthur"]])).toEqual([
      {
        name: "Squad 1",
        value:
          "**Annie** (Carry)\nPvP: Sword UR Lv 45 2★ · Gloves UR Lv 42 1★\nPvE: Gloves SSR Lv 30 (rest as PvP)\n" +
          "**Arthur** (Tank)\nArmor UR Lv 44 4★ · Boots SSR Lv 30",
      },
    ]);
  });

  it("compares whole sets in one sentence per hero", () => {
    expect(setEvidence(pieces)).toEqual([
      "Annie dealt 12% more against Demon King Blight with the PvE set (Gloves SSR Lv 30 instead of Gloves UR Lv 42 1★): 1.1B vs 1B on average, 3 and 2 fights.",
    ]);
  });

  it("names the next star in blueprint order, each piece to 4★ first", () => {
    // Annie's sword (2★) comes before her gloves; Arthur's armor is at 4★ already
    expect(nextStar(pieces, ["Arthur", "Annie"])).toBe("Annie's sword UR Lv 45 2★ → 3★");
    const done = pieces.map((p) => (p.hero === "Annie" ? { ...p, stars: 4 } : p));
    // Annie's gloves (UR 4★ against players) are done; Arthur's boots are SSR and need a UR pair first
    expect(nextStar(done, ["Annie", "Arthur"])).toBe("Arthur's boots is SSR: forge a UR one first (it takes stars from Lv 10).");
  });

  it("gives the carry the SSR gloves against monsters and the UR pair against players", () => {
    const pve = optimizeGear(pieces, ["Annie", "Arthur"], "PvE");
    expect(pve.get("Annie")?.find((x) => x.slot === "Gloves")?.move.piece?.rarity).toBe("SSR");
    expect(pve.get("Arthur")?.find((x) => x.slot === "Gloves")?.move).toMatchObject({ from: "Annie" });
    const pvp = optimizeGear(pieces, ["Annie", "Arthur"], "PvP");
    expect(pvp.get("Annie")?.find((x) => x.slot === "Gloves")?.move.piece?.rarity).toBe("UR");
  });

  it("writes the advice per hero", () => {
    const [f] = optimizeFields(pieces, [["Annie", "Arthur"]], "PvP");
    expect(f?.value).toBe(
      // the tank keeps the armor and boots (they matter most to him); the second gloves go to him
      "**Annie** (Carry)\nSword UR Lv 45 2★ · Gloves UR Lv 42 1★ · Armor: none known · Boots: none known\n" +
        "**Arthur** (Tank)\nSword: none known · Gloves SSR Lv 30 (from Annie) · Armor UR Lv 44 4★ · Boots SSR Lv 30",
    );
  });
});
