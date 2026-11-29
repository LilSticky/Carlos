import { describe, expect, it } from "vitest";
import { cardEmbeds, COLORS, embedText, epigraphText, factionBonusText, gearText, readCard } from "./card.js";

const heroes = [
  { hero: "Hero A", level: 140, stars: 8, gear: "20/40/20/30", gearQuality: "orange/orange/orange/orange", skills: "12/20/14/15", faction: "Warrior" },
  { hero: "Hero B", level: 140, stars: 10, gear: "60/30/40/40", gearQuality: "red/orange/orange/orange", skills: "18/30/30/30", faction: "Warrior" },
];
const memberAnswer = {
  matches: [
    { name: "Alpha", kingdom: "330", alliance: "REB", member: true },
    { name: "Alphonse", kingdom: "329", alliance: "ONE", member: false },
  ],
  player: {
    name: "Alpha", member: true, kingdom: "330", alliance: "REB", rank: "R4",
    tracker: { might: 83775007, level: 28, kills30: 338193, battleKills: 336565, battleMightLost: 20889471, mightPlace: 8, of: 100 },
    readiness: { score: 36, bledOut: true, mightPeak: 89810077, lastBattle: "2026-11-21", lost: 20889471, regained: "14854401", why: "bled out: Might 7% below its peak", updated: "2026-11-24" },
    intel: {
      reports: 2, lastSeen: "2026-11-24 15:14:14", bestPower: 19600000, lineup: 15100000, raven: 6900000, tech: 3100000,
      curio: 570000, soldier: 4400000, hallOfHonor: 63600, playerLevel: 28, ravenLevel: "Lv.125 5* skill Lv.125 5*",
      epigraphs: "orange 3/orange 3/orange 3/purple 4", faction: "Warrior",
      squads: [{ n: 1, seen: "2026-11-24", result: "Defeat", power: 19600000, lineup: 15100000, raven: 6900000, tech: 3100000, ravenLevel: 125, ravenStars: 5, ravenSkillLevel: 125, ravenSkillStars: 4, troopTier: "T9", heroes }],
    },
  },
};

describe("readCard", () => {
  it("reads the sheet's answer and drops what it cannot use", () => {
    const card = readCard({ ...memberAnswer, player: { ...memberAnswer.player, tracker: "nonsense" } });
    expect(card?.player?.name).toBe("Alpha");
    expect(card?.player?.tracker).toBeUndefined();
    expect(readCard({ player: 5 })?.player).toBeNull();
  });
});

describe("cardEmbeds", () => {
  const [profile, squad] = cardEmbeds(readCard(memberAnswer)!);

  it("heads the card with name, side, rank, level and faction", () => {
    expect(profile?.title).toBe("Alpha");
    expect(profile?.author?.name).toBe("[REB] · Kingdom #330");
    expect(profile?.description).toBe("R4 · Level 28 · Warrior");
    expect(profile?.color).toBe(COLORS.bledOut);
  });

  it("shows Might, readiness and report values as fields", () => {
    const f = Object.fromEntries((profile?.fields ?? []).map((x) => [x.name, x.value]));
    expect(f["Might"]).toBe("83.8M");
    expect(f["Place in the alliance"]).toBe("#8 of 100");
    expect(f["Combat readiness"]).toBe("**36**/100 · bled out");
    expect(f["Last battle"]).toBe("2026-11-21: lost 20.9M, 71% back");
    expect(f["Raven"]).toBe("Lv.125 5★ · skill Lv.125 4★");
    expect(f["Epigraphs"]).toBe("3× orange 3, purple 4");
    expect(f["Also found"]).toBe("Alphonse ([ONE] · Kingdom #329)");
    expect(f["Last seen at"]).toBeUndefined(); // never where our own members sit
  });

  it("leaves out what is not known", () => {
    const f = (profile?.fields ?? []).map((x) => x.name);
    expect(f).not.toContain("Arena");
    expect(f).not.toContain("Might, 30 days");
  });

  it("gives each squad a hero table with gear and skills", () => {
    expect(squad?.title).toBe("Squad 1 · 19.6M battle power");
    expect(squad?.description).toContain("Hero B 140 10 60+ 30 40 40 18 30 30 30");
    expect(squad?.footer?.text).toBe("Seen 2026-11-24 · Defeat");
  });

  it("shows a player of another alliance in their colour, with where they were seen", () => {
    const other = readCard({
      matches: [],
      player: { name: "Zed", member: false, kingdom: "329", alliance: "ONE", intel: { reports: 1, location: "X:128 Y:128", bestPower: 15700000 } },
    })!;
    const [p] = cardEmbeds(other);
    expect(p?.color).toBe(COLORS.theirs);
    expect(p?.fields?.find((x) => x.name === "Last seen at")?.value).toBe("X:128 Y:128");
  });

  it("says so when nothing is known", () => {
    const [p] = cardEmbeds(readCard({ matches: [], player: { name: "New", member: true, kingdom: "330", alliance: "REB" } })!);
    expect(p?.description).toContain("Nothing known yet");
  });

  it("lists the usual squads, their recent upgrades and older variations", () => {
    const withRoster = structuredClone(memberAnswer) as typeof memberAnswer & { player: { intel: { roster: unknown[] } } };
    withRoster.player.intel.roster = [
      { group: "Usual squads", setup: "Squad 1", heroes: "Hero A 140 8*, Hero B 140 10*", bonus: "20%", power: 19600000, powerFrom: "Battle power", seen: "2026-11-24" },
      { group: "Usual squads", setup: "Squad 2", heroes: "Hero F 120", power: 8626140, powerFrom: "Squad Might", seen: "2026-11-20" },
      { group: "Recent upgrades", setup: "Squad 1", heroes: "Hero A 140 8*", power: 19600000, seen: "2026-11-24", note: "Hero B replaced Hero C: 17.1M -> 19.6M" },
      { group: "Older variations", setup: "Squad 1, earlier 1", heroes: "Hero C 130", power: 17100000, powerFrom: "Battle power", seen: "2026-11-10", note: "Hero C instead of Hero B" },
    ];
    const embeds = cardEmbeds(readCard(withRoster)!);
    const roster = embeds.find((e) => e.title === "Squads");
    const fields = roster?.fields ?? [];
    const f = Object.fromEntries(fields.map((x) => [x.name, x.value]));
    // a grid of two squads side by side, then the shoutouts across, then what each squad had before
    expect(fields.slice(0, 2).every((x) => x.inline)).toBe(true);
    expect(f["Squad 1 · 19.6M"]).toBe("Hero A · Lv 140 · 8★\nHero B · Lv 140 · 10★\n-# 20% bonus · seen 24.11.");
    expect(f["Squad 2 · 8.6M Might"]).toBe("Hero F · Lv 120\n-# seen 20.11.");
    expect(f["Recent upgrades"]).toBe("↑ **Squad 1** · Hero B replaced Hero C: 17.1M → 19.6M · 24.11.");
    expect(fields.find((x) => x.name === "Recent upgrades")?.inline).toBe(false);
    expect(f["Squad 1 before"]).toBe("**17.1M** Hero C instead of Hero B\n-# last seen 10.11.");
    expect(embeds[1]).toBe(roster); // right after the profile
  });

  it("shows the top setups apart in a grid, one lineup per purpose", () => {
    const withSetups = structuredClone(memberAnswer) as typeof memberAnswer & { player: { intel: { setups: unknown[] } } };
    withSetups.player.intel.setups = [
      ...[1, 2, 3, 4].map((i) => ({ group: "Against players", setup: `Pure Warrior ${i}`, heroes: "Hero A 140 8*, Hero B 120", power: 10000000 * i, powerFrom: "Battle power" })),
      { group: "Bait squad", setup: "Fewest losses 1", heroes: "Hero Z 50", losses: 0, note: "In a lost fight against players" },
      { group: "Bait squad", setup: "Fewest losses 2", heroes: "Hero Y 60", losses: 40, note: "In the Cheese Trap" },
      { group: "Demon King", setup: "vs Warrior form 1", heroes: "Hero K 150", damage: 1577535551 },
      { group: "Demon King", setup: "vs Warrior form 2", heroes: "Hero L 150", damage: 900000000 },
      { group: "Demon King", setup: "vs Ranger form 1", heroes: "Hero K 150", damage: 1900000000 },
      { group: "Demon King", setup: "vs Warlock form 1", damage: 1200000000 },
      { group: "Cheese Trap", setup: "Most damage 1", heroes: "Hero M 90", damage: 3100000 },
      { group: "Undead Siege", setup: "2026-11-21 squad 1", heroes: "Hero N 90", power: 5000000, powerFrom: "Battle power" },
      { group: "Other events", setup: "Elixir Scramble 1", damage: 2500000, note: "Most damage" },
    ];
    const embeds = cardEmbeds(readCard(withSetups)!);
    const top = embeds.find((e) => e.title === "Top setups");
    const cells = (top?.fields ?? []).filter((x) => x.name !== "​").map((x) => [x.name, x.value]);
    expect(top?.fields?.every((x) => x.inline)).toBe(true);
    expect(cells).toEqual([
      // the strongest of the lineups ranked by power
      ["Against players", "**40M** Pure Warrior\nHero A · Lv 140 · 8★\nHero B · Lv 120"],
      // the fewest soldiers lost, wherever it was
      ["Bait squad", "**0 lost** in a lost fight against players\nHero Z · Lv 50"],
      // one per form; the forms where the same heroes did best share a cell
      ["Demon King", "**1.6B damage** vs Warrior form\n**1.9B damage** vs Ranger form\nHero K · Lv 150"],
      ["Demon King", "**1.2B damage** vs Warlock form\n-# heroes not seen"],
      ["Cheese Trap", "**3.1M damage**\nHero M · Lv 90"],
      // no Undead Siege on the card
      ["Other events", "**2.5M damage** Elixir Scramble\n-# heroes not seen"],
    ]);
  });

  it("keeps a full card with squads and setups within Discord's limits", () => {
    const full = structuredClone(memberAnswer) as typeof memberAnswer & { player: { intel: { roster: unknown[]; setups: unknown[] } } };
    const heroes = "Hero Alpha 140 8*, Hero Bravo 140 10*, Hero Charlie 135 7*, Hero Delta 130 6*, Hero Echo 128 5*";
    full.player.intel.roster = [
      ...[1, 2, 3, 4].map((i) => ({ group: "Usual squads", setup: `Squad ${i}`, heroes, bonus: "20%", power: 19600000, powerFrom: "Battle power", seen: "2026-11-24" })),
      ...[1, 2, 3].map((i) => ({ group: "Recent upgrades", setup: `Squad ${i}`, heroes, power: 19600000, seen: "2026-11-24", note: "Hero Bravo replaced Hero Foxtrot: 17.1M -> 19.6M" })),
      ...[1, 2, 3, 4].flatMap((i) => [1, 2, 3].map((j) => ({ group: "Older variations", setup: `Squad ${i}, earlier ${j}`, heroes, power: 17100000, powerFrom: "Battle power", seen: "2026-11-10", note: "Hero Foxtrot instead of Hero Bravo" }))),
    ];
    full.player.intel.setups = ["Against players", "Canyon Conquest", "Calculated", "Demon King", "Cheese Trap", "Undead Siege", "Other events"].flatMap((g) =>
      [1, 2, 3, 4].map((i) => ({ group: g, setup: `Setup ${i}`, heroes, power: 10000000 * i, powerFrom: "Battle power" })),
    );
    const embeds = cardEmbeds(readCard(full)!);
    expect(embeds.map((e) => e.title)).toEqual(expect.arrayContaining(["Squads", "Top setups"]));
    expect(embeds.reduce((a, e) => a + embedText(e), 0)).toBeLessThan(6000);
    for (const e of embeds) expect((e.fields ?? []).length).toBeLessThanOrEqual(25);
  });

  it("stays within Discord's 6000 characters", () => {
    const big = structuredClone(memberAnswer);
    big.player.intel.squads = [1, 2, 3, 4].map((n) => ({ ...memberAnswer.player.intel.squads[0]!, n }));
    const all = cardEmbeds(readCard(big)!);
    expect(all.length).toBeLessThanOrEqual(10);
    expect(all.reduce((a, e) => a + embedText(e), 0)).toBeLessThan(6000);
  });
});

describe("factionBonusText", () => {
  const base = { n: 1, heroes: [] };
  it("shows the worked-out bonus with the heroes' factions and the Might it adds", () => {
    expect(factionBonusText({ ...base, factionPercent: 20, factionSame: 5, factionMix: "5 Warlock", factionKnown: true, lineupBonus: 2100000 }))
      .toBe("20% · 5 Warlock · +2.1M Might");
    expect(factionBonusText({ ...base, factionPercent: 0, factionSame: 2, factionMix: "2 Warrior, 2 Ranger, 1 Warlock", factionKnown: true }))
      .toBe("0% · 2 Warrior, 2 Ranger, 1 Warlock");
  });
  it("says the bonus may be higher while a hero's faction is unknown", () => {
    expect(factionBonusText({ ...base, factionPercent: 15, factionSame: 4, factionMix: "4 Warrior, 1 unknown", factionKnown: false }))
      .toBe("15% or more · 4 Warrior, 1 unknown");
  });
  it("falls back to the report's own percentage without heroes", () => {
    expect(factionBonusText({ ...base, factionBonus: "20%" })).toBe("20%");
    expect(factionBonusText(base)).toBeUndefined();
  });
});

describe("texts", () => {
  it("marks red gear and counts epigraphs", () => {
    expect(gearText("60/30", "red/orange")).toBe("60+ 30");
    expect(gearText(undefined, undefined)).toBe("-");
    expect(epigraphText("a/a/b")).toBe("2× a, b");
  });
});
