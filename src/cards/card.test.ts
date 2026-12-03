import { describe, expect, it } from "vitest";
import { cardEmbeds, cardPage, COLORS, embedText, epigraphText, factionBonusText, gearText, pageAvailable, readCard, usualSquads } from "./card.js";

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
    readiness: { score: 36, bledOut: true, barracksFill: 0.45, barracksCertainty: "low", mightPeak: 89810077, lastBattle: "2026-11-21", lost: 20889471, regained: "14854401", why: "bled out: Might 7% below its peak", updated: "2026-11-24" },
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

describe("card pages", () => {
  const card = readCard(memberAnswer)!;
  const [profile] = cardPage(card, "overview");
  const f = Object.fromEntries((profile?.fields ?? []).map((x) => [x.name, x.value]));

  it("heads the overview with name, side, rank, level and faction", () => {
    expect(profile?.title).toBe("Alpha");
    expect(profile?.author?.name).toBe("[REB] · Kingdom #330");
    expect(profile?.description).toBe("R4 · Level 28 · Warrior");
    expect(profile?.color).toBe(COLORS.bledOut);
  });

  it("stacks tracker values, readiness and report values in blocks, no grid", () => {
    expect(profile?.fields?.some((x) => x.inline)).toBe(false);
    expect(f["Might"]).toBe("**83.8M** · #8 of 100 in the alliance");
    expect(f["Combat readiness"]).toBe(
      "**36**/100 · Bled out: barracks 45% full (certainty low)\nMight peak since the battle 89.8M · last battle 2026-11-21: lost 20.9M, 71% back",
    );
    // the online share only while the tracker sends last-online times
    expect(f["Combat readiness"]).not.toContain("online");
    expect(f["From reports"]).toBe("Best battle power **19.6M** · Lineup 15.1M\nCurio 570K · Soldier 4.4M · Hall of Honor 63.6K");
    expect(f["Also found"]).toBe("Alphonse ([ONE] · Kingdom #329)");
    expect(f["From reports"]).not.toContain("Last seen at"); // never where our own members sit
  });

  it("keeps Raven and Tech for their own pages", () => {
    expect(Object.keys(f)).not.toContain("Raven");
    expect(JSON.stringify(profile)).not.toContain("Epigraph");
  });

  it("shows a player of another alliance in their colour, with where they were seen", () => {
    const other = readCard({
      matches: [],
      player: { name: "Zed", member: false, kingdom: "329", alliance: "ONE", intel: { reports: 1, location: "X:128 Y:128", bestPower: 15700000 } },
    })!;
    const [p] = cardPage(other, "overview");
    expect(p?.color).toBe(COLORS.theirs);
    expect(p?.fields?.find((x) => x.name === "From reports")?.value).toContain("Last seen at X:128 Y:128");
  });

  it("says so when nothing is known, and greys out the empty pages", () => {
    const empty = readCard({ matches: [], player: { name: "New", member: true, kingdom: "330", alliance: "REB" } })!;
    expect(cardPage(empty, "overview")[0]?.description).toContain("Nothing known yet");
    for (const page of ["squads", "lineups", "gear", "tech", "raven"] as const) expect(pageAvailable(empty.player!, page)).toBe(false);
  });

  it("lists the usual squads stacked with their upgrades, without older variations or dates", () => {
    const withRoster = structuredClone(memberAnswer) as typeof memberAnswer & { player: { intel: { roster: unknown[] } } };
    withRoster.player.intel.roster = [
      { group: "Usual squads", setup: "Squad 1", heroes: "Hero A 140 8*, Hero B 140 10*", bonus: "20%", power: 19600000, powerFrom: "Battle power", seen: "2026-11-24" },
      { group: "Usual squads", setup: "Squad 2", heroes: "Hero F 120", power: 8626140, powerFrom: "Squad Might", seen: "2026-11-20" },
      { group: "Recent upgrades", setup: "Squad 1", heroes: "Hero A 140 8*", power: 19600000, seen: "2026-11-24", note: "Hero B replaced Hero C: 17.1M -> 19.6M" },
      { group: "Older variations", setup: "Squad 1, earlier 1", heroes: "Hero C 130", power: 17100000, powerFrom: "Battle power", seen: "2026-11-10", note: "Hero C instead of Hero B" },
    ];
    const c = readCard(withRoster)!;
    const [squads] = cardPage(c, "squads");
    expect(squads?.title).toBe("Alpha · Squads");
    expect(squads?.fields?.map((x) => [x.name, x.value])).toEqual([
      ["Squad 1 · 19.6M · 20% bonus", "Hero A · Lv 140 · 8★\nHero B · Lv 140 · 10★"],
      ["Squad 2 · 8.6M Might", "Hero F · Lv 120"],
      ["Recent upgrades", "↑ **Squad 1** · Hero B replaced Hero C: 17.1M → 19.6M · 24.11."],
    ]);
    expect(usualSquads(c.player!)).toEqual([["Hero A", "Hero B"], ["Hero F"]]);
  });

  it("says when the player set the squads themselves", () => {
    const set = structuredClone(memberAnswer) as typeof memberAnswer & { player: { intel: { roster: unknown[] } } };
    set.player.intel.roster = [{ group: "Usual squads", setup: "Squad 1", heroes: "Hero A 140", note: "Set by Alpha (2026-11-29)" }];
    expect(cardPage(readCard(set)!, "squads")[0]?.description).toContain("As Alpha set them");
  });

  it("falls back to the squad screenshot when no report showed the squads", () => {
    const shot = readCard({ matches: [], player: { name: "S", member: true, screenshot: { date: "2026-11-20", squads: [{ squad: "1", might: 9000000, heroes: [{ hero: "Hero Q", level: 90, stars: 4 }] }] } } })!;
    expect(cardPage(shot, "squads")[0]?.fields?.[0]).toEqual({ name: "Squad 1 · 9M Might", value: "Hero Q · Lv 90 · 4★" });
  });

  it("shows one lineup per purpose, the same heroes for several purposes once", () => {
    const withSetups = structuredClone(memberAnswer) as typeof memberAnswer & { player: { intel: { setups: unknown[] } } };
    withSetups.player.intel.setups = [
      ...[1, 2, 3, 4].map((i) => ({ group: "Against players", setup: `Pure Warrior ${i}`, heroes: "Hero A 140 8*, Hero B 120", power: 10000000 * i, powerFrom: "Battle power" })),
      { group: "Canyon Conquest", setup: "Strongest 1", heroes: "Hero A 140 8*, Hero B 120", power: 30000000, powerFrom: "Squad Might" },
      { group: "Bait squad", setup: "Fewest losses 1", heroes: "Hero Z 50", losses: 0, note: "In a lost fight against players" },
      { group: "Bait squad", setup: "Fewest losses 2", heroes: "Hero Y 60", losses: 40, note: "In the Cheese Trap" },
      { group: "Demon King", setup: "vs Warrior form 1", heroes: "Hero K 150", factions: "5 Warlock", damage: 1577535551 },
      { group: "Demon King", setup: "vs Warrior form 2", heroes: "Hero L 150", damage: 900000000 },
      { group: "Demon King", setup: "vs Ranger form 1", heroes: "Hero K 150", factions: "5 Warlock", damage: 1900000000 },
      { group: "Demon King", setup: "vs Warlock form 1", damage: 1200000000 },
      { group: "Cheese Trap", setup: "Most damage 1", heroes: "Hero M 90", damage: 3100000 },
      { group: "Undead Siege", setup: "2026-11-21 squad 1", heroes: "Hero N 90", power: 5000000, powerFrom: "Battle power" },
      { group: "Other events", setup: "Elixir Scramble 1", damage: 2500000, note: "Most damage" },
    ];
    const [page] = cardPage(readCard(withSetups)!, "lineups");
    expect(page?.fields?.some((x) => x.inline)).toBe(false);
    expect(page?.fields?.map((x) => [x.name, x.value])).toEqual([
      // the same heroes did best against players and in Canyon Conquest: one entry for both
      ["Against players · Canyon Conquest", "Against players: **40M** Pure Warrior\nCanyon Conquest: **30M Might** Strongest\nHero A · Lv 140 · 8★\nHero B · Lv 120"],
      ["Bait squad", "**0 lost** in a lost fight against players\nHero Z · Lv 50"],
      [
        "Demon King",
        "**1.6B damage** vs Warrior form\n**1.9B damage** vs Ranger form\nHero K · Lv 150\n" +
          "-# Ranger heroes deal 50% more to the Warrior form; this lineup is mostly Warlock.\n" +
          "-# Harper or Bell (from 6★, ultimate Lv 10) raise the team's damage.\n" +
          "-# Key helper for a Warlock squad here: Stellar (more damage against monsters).",
      ],
      [
        "Demon King",
        "**1.2B damage** vs Warlock form\n-# heroes not seen\n-# Key helper for a Warrior squad here: Claire or Celia (more damage against monsters).\n-# Harper or Bell (from 6★, ultimate Lv 10) raise the team's damage.",
      ],
      ["Cheese Trap", "**3.1M damage**\nHero M · Lv 90"],
      // no Undead Siege on the card
      ["Other events", "**2.5M damage** Elixir Scramble\n-# heroes not seen"],
    ]);
  });

  it("shows the gear per hero, PvP and PvE apart, then the next star", () => {
    const g = structuredClone(memberAnswer) as typeof memberAnswer & { player: { intel: { roster: unknown[]; gear: unknown[] } } };
    g.player.intel.roster = [{ group: "Usual squads", setup: "Squad 1", heroes: "Annie 140, Arthur 140" }];
    g.player.intel.gear = [
      { hero: "Zed", role: "Tank", slot: "Gloves", rarity: "SR", level: 15, now: "PvP, PvE", last: "2026-11-20" },
      { hero: "Annie", role: "Carry", slot: "Sword", rarity: "UR", level: 45, stars: 2, now: "PvP, PvE", last: "2026-11-22" },
      { hero: "Annie", role: "Carry", slot: "Gloves", rarity: "UR", level: 42, stars: 1, now: "PvP", last: "2026-11-22" },
      { hero: "Annie", role: "Carry", slot: "Gloves", rarity: "SSR", level: 30, stars: 3, now: "PvE", last: "2026-11-23" },
      { hero: "Arthur", role: "Tank", slot: "Armor", rarity: "UR", level: 40, now: "PvP, PvE", last: "2026-11-24" },
    ];
    const [page] = cardPage(readCard(g)!, "gear");
    expect(page?.fields?.map((x) => [x.name, x.value])).toEqual([
      // no stars on the SSR gloves: only UR pieces take them
      ["Squad 1", "**Annie** (Carry)\nPvP: Sword UR Lv 45 2★ · Gloves UR Lv 42 1★\nPvE: Gloves SSR Lv 30 (rest as PvP)\n**Arthur** (Tank)\nArmor UR Lv 40"],
      ["Other heroes", "**Zed** (Tank)\nGloves SR Lv 15"],
      ["Next star", "Annie's sword UR Lv 45 2★ → 3★"],
    ]);
    expect(page?.footer?.text).toBe("Latest report with gear: 2026-11-24");
  });

  it("puts Completed first, then every tree, then what to research next and what can wait", () => {
    const t = structuredClone(memberAnswer) as typeof memberAnswer & { player: { intel: { techTrees: unknown[]; roster: unknown[] } } };
    t.player.intel.roster = [{ group: "Usual squads", setup: "Squad 1", heroes: "Annie 140", factions: "5 Warlock" }];
    t.player.intel.techTrees = [
      { tree: "Squad 1", percent: 100, seen: "2026-11-20" },
      { tree: "Squad 2", percent: 4 },
      { tree: "Hero", percent: 41 },
      { tree: "Soldier", percent: 82, seen: "2026-11-22" },
      { tree: "Elite Troop", percent: 30 },
      { tree: "Warlock Mastery", percent: 0 },
    ];
    const [page] = cardPage(readCard(t)!, "tech");
    expect(page?.description).toBe("Tech power **3.1M** · T9 troops · main squad Warlock");
    expect(page?.fields?.map((x) => x.name)).toEqual(["Completed", "Trees", "Research next", "Leave for later"]);
    expect(page?.fields?.[1]?.value).toBe("Squad 2 4% · Hero 41% · Soldier 82% · Elite Troop 30% · Warlock Mastery 0%");
    // T9: Soldier first, up to the node that opens T10
    expect(page?.fields?.[2]?.value).toBe("1. **Soldier** 82%: up to the node that opens T10 troops, the biggest step for every fight");
    expect(page?.footer?.text).toBe("Tech window of 2026-11-22 · economy research does not show in battle reports");
  });

  it("shows the Raven's two levels, its epigraphs and its gear by name", () => {
    const r = structuredClone(memberAnswer) as typeof memberAnswer & { player: { intel: { ravenInfo: unknown; roster: unknown[] } } };
    r.player.intel.roster = [{ group: "Usual squads", setup: "Squad 1", heroes: "Annie 140", factions: "5 Warlock" }];
    r.player.intel.ravenInfo = { power: 6900000, level: 125, stars: 5, skillLevel: 125, skillStars: 4, evolve: 120, epigraphStar: 1, epigraphs: "orange 3 Warlock Initiative/orange 1 Warlock Support", gear: "7/7/7/8/6/6/6/5", gearPieces: [{ piece: "Top A", level: "7" }, { piece: "Top Mask", level: "8" }, { piece: "Low A", level: "6" }, { piece: "Low Cloak", level: "5" }], heroAtk: 13143, heroDef: 13103, heroHp: 1787041, seen: "2026-11-24" };
    const [page] = cardPage(readCard(r)!, "raven");
    expect(page?.fields?.map((x) => [x.name, x.value])).toEqual([
      ["Raven", "Power **6.9M** · Level 125 · Evolve 120 (next stage at 150)"],
      ["Epigraphs", "Initiative: UR Warlock 3★\nSupport: UR Warlock 1★\nNext star: Support epigraph to 2★"],
      ["Raven gear", "Top A 7 · Low A 6\nTop Mask **8** · Low Cloak **5**"],
      ["Boost to every hero", "ATK 13.1K · DEF 13.1K · HP 1.8M"],
    ]);
  });

  it("shows the skills of one squad at a time, from the heroes' Skill tabs or else battle reports", () => {
    const s = structuredClone(memberAnswer) as typeof memberAnswer & { player: { intel: { roster: unknown[]; heroes: unknown[] } } };
    s.player.intel.roster = [
      { group: "Usual squads", setup: "Squad 1", heroes: "Annie 140 10*, Ulfrid 140 10*" },
      { group: "Usual squads", setup: "Squad 3", heroes: "Marlena 140 10*" },
    ];
    s.player.intel.heroes = [
      { hero: "Annie", stars: 10, skillPage: "6/7/12/6/1", skillPageSeen: "2026-11-30", skillCap: 30 },
      { hero: "Ulfrid", stars: 10, skills: "10/15/10/10" },
      { hero: "Marlena", stars: 10, skillPage: "20/20/20/20/1" },
    ];
    const c = readCard(s)!;
    expect(pageAvailable(c.player!, "skills")).toBe(true);
    expect(pageAvailable(c.player!, "skills2")).toBe(true);
    expect(pageAvailable(c.player!, "skills3")).toBe(false);
    const [first] = cardPage(c, "skills");
    expect(first?.title).toBe("Alpha · Skills · Squad 1");
    expect(first?.fields?.map((x) => x.name)).toEqual(["Level next", "Annie · Carry · 10★", "Ulfrid · Tank · 10★"]);
    expect(first?.fields?.[0]?.value).toMatch(/^1\. \*\*Annie\*\* · Surprise Gift \(active\) Lv 7 → 10/);
    expect(first?.description).toMatch(/1 of 2 heroes has levels only from battle reports/);
    expect(first?.description).not.toMatch(/no skill levels yet/);
    expect(first?.fields?.[2]?.value).toMatch(/Lunar Howl \(active\) · Lv \*\*15\*\*/);
    expect(first?.footer?.text).toBe("Latest Skill tab: 2026-11-30");
    const [second] = cardPage(c, "skills2");
    expect(second?.title).toBe("Alpha · Skills · Squad 3");
    expect(second?.fields?.map((x) => x.name)).toEqual(["Level next", "Marlena · Carry · 10★"]);
  });

  it("keeps every page within Discord's limits", () => {
    const full = structuredClone(memberAnswer) as typeof memberAnswer & { player: { intel: { roster: unknown[]; setups: unknown[]; heroes: unknown[] } } };
    const heroes = "Hero Alpha 140 8*, Hero Bravo 140 10*, Hero Charlie 135 7*, Hero Delta 130 6*, Hero Echo 128 5*";
    full.player.intel.roster = [
      ...[1, 2, 3, 4].map((i) => ({ group: "Usual squads", setup: `Squad ${i}`, heroes, bonus: "20%", power: 19600000, powerFrom: "Battle power" })),
      ...[1, 2, 3].map((i) => ({ group: "Recent upgrades", setup: `Squad ${i}`, heroes, seen: "2026-11-24", note: "Hero Bravo replaced Hero Foxtrot: 17.1M -> 19.6M" })),
    ];
    full.player.intel.setups = ["Against players", "Bait squad", "Canyon Conquest", "Calculated", "Demon King", "Cheese Trap", "Other events"].flatMap((g) =>
      [1, 2, 3].map((i) => ({ group: g, setup: `Setup ${i}`, heroes: `${heroes} ${g}`, power: 10000000 * i, powerFrom: "Battle power" })),
    );
    full.player.intel.heroes = Array.from({ length: 30 }, (_, i) => ({ hero: `Hero Number ${i}`, level: 140, gear: "60/60/60/60", gearQuality: "red/red/red/red", gearStars: "5/5/5/5" }));
    const c = readCard(full)!;
    for (const page of ["overview", "squads", "lineups", "gear", "skills", "skills4", "tech", "raven"] as const) {
      for (const e of cardPage(c, page)) {
        expect(embedText(e)).toBeLessThan(6000);
        expect((e.fields ?? []).length).toBeLessThanOrEqual(25);
      }
    }
  });

  it("gives /tracker the overview with the squads", () => {
    expect(cardEmbeds(card).map((e) => e.title)).toEqual(["Alpha"]);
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

describe("the Demon King advice", () => {
  const advice = {
    day: "2026-12-04", nextDay: false, form: "Ranger", counter: "Warlock", from: "guide", bonus: 15, counterHeroes: 4,
    lineup: [
      { hero: "Hero H", faction: "Warrior", might: 7000000, mightUnknown: false, front: true, why: "raises the team's damage against monsters" },
      { hero: "Hero S", faction: "Warlock", might: 0, mightUnknown: true, front: true, why: "Warlock: +50% against this form; Might not seen yet" },
      { hero: "Hero A", faction: "Warlock", might: 9000000, mightUnknown: false, front: false, why: "Warlock: +50% against this form; damage dealer" },
    ],
    estimate: 450000000, estimateHits: 2, best: { damage: 500000000, day: "2026-12-01", heroes: [] }, bestToday: null,
    thresholds: { best: 700000000, reached: 1, of: 3, next: 1000000000, gap: 300000000, until: "2026-12-14", daysLeft: 11 },
    tips: ["Use all 10 attacks."],
  };

  it("leads the Event Lineups page, which it opens on its own", () => {
    const withKing = structuredClone(memberAnswer) as typeof memberAnswer & { player: { intel: Record<string, unknown> } };
    withKing.player.intel.setups = [];
    withKing.player.intel.demonKing = advice;
    const card = readCard(withKing)!;
    expect(pageAvailable(card.player!, "lineups")).toBe(true);
    const [page] = cardPage(card, "lineups");
    const field = page!.fields![0]!;
    expect(field.name).toBe("Demon King today: Ranger form");
    expect(field.value.split("\n")).toEqual([
      "Warlock heroes deal 50% more to it.",
      "One hit about **450M**, best so far **500M** (01.12.), lineup bonus 15%.",
      "Next damage reward at **1B**: 300M to go (1 of 3 reached). Claim until 14.12., 11 days left.",
      "Front: **Hero H** 7M (raises the team's damage against monsters)",
      "Front: **Hero S** (Warlock: +50% against this form; Might not seen yet)",
      "Back: **Hero A** 9M (Warlock: +50% against this form; damage dealer)",
      "-# Use all 10 attacks.",
    ]);
  });

  it("leaves the field out without a lineup, and a bad answer does not break the card", () => {
    const bad = structuredClone(memberAnswer) as typeof memberAnswer & { player: { intel: Record<string, unknown> } };
    bad.player.intel.setups = [];
    bad.player.intel.demonKing = "nonsense";
    expect(pageAvailable(readCard(bad)!.player!, "lineups")).toBe(false);
  });
});
