import type { APIEmbedField } from "discord.js";
import { cut } from "./format.js";
import { leadOrder } from "./gear.js";

/**
 * Hero skills on the player card: which skill of a squad's heroes to level next. The levels come from the hero's
 * own Skill tab (kind "hero" of the uploads), which always shows the five skills in the same places: left the auto
 * attack and below it the active skill, right the ultimate, below it the passive and below that the support skill
 * (from 8 stars). The sheet sends them in that order ("6/12/11/5/1"). Battle reports show the first four in the same
 * order (auto attack, active, ultimate, passive; checked against Skill tabs of the same heroes), but small and easily
 * misread: they fill in for heroes without a Skill tab, and over a Skill tab only where a later report shows a
 * higher level. When in doubt, the Skill tab wins.
 *
 * The order per hero comes from player guides (knowledge base: Squad building, Hero skills); the skill names and
 * slots from the game-data wiki. The rule across a squad: every skill to Lv 10 first (not the auto attack of tanks
 * and supports), then the damage dealers' key skills to Lv 30, their other skills, then the support's, then the
 * tanks'. The support skill works only while the hero is in the active lineup. It unlocks at 8 stars and has a
 * single level, so it costs few badges and is taken as levelled from 8 stars on: never advised, only shown.
 */

export type SkillSlot = "auto" | "active" | "ultimate" | "passive" | "support";
/** The order of the five levels the sheet sends: the places on the Skill tab, left column then right column. */
export const SKILL_SLOTS: readonly SkillSlot[] = ["auto", "active", "ultimate", "passive", "support"];
const SLOT_LABEL: Record<SkillSlot, string> = { auto: "auto attack", active: "active", ultimate: "ultimate", passive: "passive", support: "support" };

export type Role = "Carry" | "Tank" | "Support";
type Four = readonly [Exclude<SkillSlot, "support">, Exclude<SkillSlot, "support">, Exclude<SkillSlot, "support">, Exclude<SkillSlot, "support">];

interface HeroSkills {
  readonly role: Role;
  /** Skill names: auto attack, active, ultimate, passive. */
  readonly names: readonly [string, string, string, string];
  /** The order to level them, first to last. */
  readonly order: Four;
}

const U = "ultimate", A = "active", P = "passive", T = "auto";
const h = (role: Role, auto: string, active: string, ultimate: string, passive: string, order: Four): HeroSkills => ({
  role,
  names: [auto, active, ultimate, passive],
  order,
});

/** The heroes the guides give an order for, plus the other SSR heroes (their key skill first, then the usual order). */
export const HERO_SKILLS: Readonly<Record<string, HeroSkills>> = {
  // Warlock
  annie: h("Carry", "Candy", "Surprise Gift", "Candy Jar", "Charged Gummies", [U, A, P, T]),
  joker: h("Carry", "Deal Cards", "Hearthunt Red Card", "Joker Ace", "Frenzied Emotion", [U, T, A, P]),
  ulfrid: h("Tank", "Sharp Claw", "Lunar Howl", "Throat Bite", "Wolf Bloodline", [A, P, U, T]),
  billy: h("Tank", "Wooden Frame", "Fate's Thread", "Truth and Lies", "Puppet", [U, A, P, T]),
  nicole: h("Support", "Ember Dust", "Heartwarming Flame", "Inferno Array", "Flame Soul Power", [A, P, U, T]),
  // Ranger
  cynthia: h("Carry", "Moon Blade", "Lunar Hunt", "Moonfall Dance", "Moon's Blessing", [U, A, P, T]),
  "red lady": h("Carry", "Blood Blade", "Bloodthirsty Slaughter", "Crimson Rose", "Lone Flower", [U, A, P, T]),
  louis: h("Tank", "Shackles", "Force Link", "Cross Whip", "Indomitable Spirit", [U, P, A, T]),
  shadow: h("Tank", "Smoke Cartridge", "Shadow Strike", "Shadow Hunt", "Shadow Veil", [U, A, P, T]),
  bell: h("Support", "Musical Note", "Healing Sound", "Inspiration", "Battle Anthem", [U, P, A, T]),
  // Warrior
  marlena: h("Carry", "Skybreaker Slash", "Crimson Bloom", "Peerless Blade", "War God's Will", [U, A, P, T]),
  zoya: h("Carry", "Dagger", "Mountain God Wrath", "Forest Hunter", "Lady of the Forest", [U, A, P, T]),
  daskal: h("Tank", "Battle Will", "Deadly Pierce", "Bloodshed Defense", "Resolute Fight", [U, A, P, T]),
  arthur: h("Tank", "Battle Shield", "Rock Solid", "Earthshattering", "Strong Will", [U, P, A, T]),
  harper: h("Support", "Bubble", "Vitality Bubble", "War Flute Sound", "Warrior's Anthem", [U, A, P, T]),
  claire: h("Carry", "Holy Banner", "Rain of Arrows", "Celestial Judgment", "Call of the Brave", [U, A, P, T]),
  lucius: h("Tank", "Battle Axe", "Decapitation", "Whirlwind Cut", "God of War Blessing", [A, U, P, T]),
  // other SSR heroes: the skill the hero's job rests on first
  grenwald: h("Carry", "Cast Spell", "Heartbreaker Spell", "Soul Capture Spell", "Exorcism Spell", [A, U, P, T]),
  kesso: h("Carry", "Spear Throw", "Hunting Skills", "Summon Warhawk", "Wild Survival", [A, U, P, T]),
  ash: h("Carry", "Precision Shot", "One Stone Two Birds", "Eagle Spirit Hunt", "Focus", [U, A, P, T]),
  bestar: h("Carry", "Cat Bell", "Black Cat Messenger", "Sacred Flame Kitty", "Bloodstain Tracker", [U, A, P, T]),
  sivir: h("Carry", "Hunt", "Shield Strike", "Wild Pursuit", "Hunter Bloodline", [A, U, P, T]),
  bella: h("Tank", "Swing", "Crimson Prayer", "Bloody Requiem", "Purity", [A, U, P, T]),
  griffith: h("Tank", "Serpent Flute", "Venomous Bite", "Serpent Veil", "Serpent Resonance", [A, U, P, T]),
  hastar: h("Tank", "Lash", "Undercurrent", "Wrath of Old Gods", "Scorn Guard", [U, A, P, T]),
  stellar: h("Support", "Meteorite", "Destructive Comet", "Wishing Star", "Final Starlight", [A, U, P, T]),
  celia: h("Support", "Flying Blade", "Deadly Lotus", "Ricochet Blade", "Ultimate Hunt", [U, A, P, T]),
};

/** A hero the guides do not cover: the usual order (ultimate, active, passive, auto attack last). */
const DEFAULT_ORDER: Four = [U, A, P, T];

/** "Claire (Advanced)" and "Claire" share their skills. */
export function heroSkills(hero: string): HeroSkills | undefined {
  return HERO_SKILLS[hero.toLowerCase().replace(/\s*\(.*\)\s*$/, "").trim()];
}

/** A skill's name, or its slot when the hero is not in the table. */
export function skillName(hero: string, slot: SkillSlot): string {
  const s = heroSkills(hero);
  if (slot === "support") return "Tenacity";
  return s ? s.names[(["auto", "active", "ultimate", "passive"] as const).indexOf(slot)]! : SLOT_LABEL[slot].replace(/^\w/, (c) => c.toUpperCase());
}

/**
 * The highest skill level a hero's stars allow, as Skill tabs showed it (5★ Lv 8, 6★ 10, 7★ 15, 8★ 20, 10★ 30;
 * 9★ assumed 25); levels 31 to 40 also need awakening. Undefined below 5 stars (not seen yet).
 */
export function starCap(stars: number | undefined): number | undefined {
  if (stars === undefined || stars < 5) return undefined;
  return ({ 5: 8, 6: 10, 7: 15, 8: 20, 9: 25 } as Record<number, number>)[Math.floor(stars)] ?? 30;
}

/** A hero of a squad as the card knows it. */
export interface SkillHero {
  readonly hero: string;
  readonly stars?: number | undefined;
  /** Gear role from the sheet, for heroes the table does not know. */
  readonly role?: string | undefined;
  /** The five levels from the hero's Skill tab, in SKILL_SLOTS order: "6/12/11/5/1". */
  readonly skillPage?: string | undefined;
  readonly skillPageSeen?: string | undefined;
  /** The highest level the Skill tab showed as reachable ("6/20" -> 20). */
  readonly skillCap?: number | undefined;
  /** Four levels from battle reports (auto attack/active/ultimate/passive), as read most often lately. */
  readonly skills?: string | undefined;
  /** The day of the latest battle report that showed them. */
  readonly skillsSeen?: string | undefined;
}

type Levels = Partial<Record<SkillSlot, number>>;

/** The four levels a battle report shows, in the Skill tab's places; undefined when unreadable. */
export function readBattleSkills(text: string | undefined): Levels | undefined {
  const parts = (text ?? "").split("/").map((v) => Number(v.trim()));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n) || n > 40) || parts.every((n) => n === 0)) return undefined;
  return { auto: parts[0]!, active: parts[1]!, ultimate: parts[2]!, passive: parts[3]! };
}

/**
 * A hero's skill levels and where they come from: the Skill tab, battle reports, or both (a report after the Skill
 * tab showed a higher level for some skill: skills only go up, so that level is newer; a lower one is a misreading).
 */
export function skillLevels(x: SkillHero): { levels: Levels; source: "page" | "battle" | "both" } | undefined {
  const page = readSkillPage(x.skillPage), battle = readBattleSkills(x.skills);
  if (!page) return battle ? { levels: battle, source: "battle" } : undefined;
  if (!battle || !x.skillsSeen || !x.skillPageSeen || x.skillsSeen <= x.skillPageSeen) return { levels: page, source: "page" };
  const levels: Levels = { ...page };
  let newer = false;
  for (const s of ["auto", "active", "ultimate", "passive"] as const) {
    if ((battle[s] ?? 0) > (page[s] ?? 0)) {
      levels[s] = battle[s]!;
      newer = true;
    }
  }
  return { levels, source: newer ? "both" : "page" };
}

/** The levels of the Skill tab by slot; undefined when there is none. */
export function readSkillPage(text: string | undefined): Partial<Record<SkillSlot, number>> | undefined {
  const parts = (text ?? "").split("/").map((v) => Number(v.trim()));
  if (parts.length !== 5 || parts.some((n) => !Number.isFinite(n))) return undefined;
  return Object.fromEntries(SKILL_SLOTS.map((s, i) => [s, parts[i]!])) as Record<SkillSlot, number>;
}

export interface SkillStep {
  readonly hero: string;
  readonly slot: SkillSlot;
  readonly name: string;
  readonly from: number;
  readonly to: number;
}

const roleOf = (x: SkillHero): Role | undefined => heroSkills(x.hero)?.role ?? (["Carry", "Tank", "Support"].includes(x.role ?? "") ? (x.role as Role) : undefined);
/** The hero's skills as the card lists them: the guide's four in the order to level them, then the support skill. */
const orderOf = (x: SkillHero): SkillSlot[] => [...(heroSkills(x.hero)?.order ?? DEFAULT_ORDER), "support"];
/** The support skill unlocks at 8 stars (readings show it at 1 even while locked, so the stars decide). */
const supportOpen = (x: SkillHero): boolean => (x.stars ?? 0) >= 8;
const capOf = (x: SkillHero): number | undefined => {
  const caps = [x.skillCap, starCap(x.stars)].filter((n): n is number => n !== undefined && n > 0);
  return caps.length ? Math.max(...caps) : undefined;
};

/**
 * The squad's skill levels to raise next, first to last (`max` of them), from the heroes with a Skill tab:
 * 1. every skill to Lv 10, heroes in lead order, each hero's skills in its order; tanks and supports skip the auto attack
 * 2. the damage dealers' two key skills to Lv 30, 3. their other skills, 4. the support's, 5. the tanks',
 * 6. the auto attacks of tanks and supports, 7. everything to Lv 40 (needs awakening) in the same order.
 * A skill at the most the hero's stars allow is skipped (see `capped`).
 */
export function nextSkills(squad: readonly SkillHero[], max = 5): SkillStep[] {
  const heroes = leadOrder(squad.map((x) => ({ hero: x.hero, role: roleOf(x) }))).map((l) => squad.find((x) => x.hero === l.hero)!);
  const levels = new Map(heroes.map((x) => [x.hero, skillLevels(x)?.levels]));
  const stages: { to: number; pick: (x: SkillHero, slot: SkillSlot, i: number) => boolean }[] = [
    { to: 10, pick: (x, slot) => slot !== "auto" || roleOf(x) === "Carry" },
    { to: 30, pick: (x, _s, i) => roleOf(x) === "Carry" && i < 2 },
    { to: 30, pick: (x, slot) => roleOf(x) === "Carry" || (roleOf(x) === undefined && slot !== "auto") },
    { to: 30, pick: (x, slot) => roleOf(x) === "Support" && slot !== "auto" },
    { to: 30, pick: (x, slot) => roleOf(x) === "Tank" && slot !== "auto" },
    { to: 30, pick: () => true },
    { to: 40, pick: () => true },
  ];
  const out: SkillStep[] = [];
  const planned = new Map<string, number>();
  for (const stage of stages) {
    for (const x of heroes) {
      const lv = levels.get(x.hero);
      if (!lv) continue;
      const cap = capOf(x);
      orderOf(x).forEach((slot, i) => {
        if (out.length >= max || !stage.pick(x, slot, i) || slot === "support" || lv[slot] === undefined) return;
        const key = `${x.hero}|${slot}`;
        const from = planned.get(key) ?? lv[slot] ?? 0;
        const to = Math.min(stage.to, cap ?? stage.to);
        if (from >= to) return;
        planned.set(key, to);
        out.push({ hero: x.hero, slot, name: skillName(x.hero, slot), from, to });
      });
    }
  }
  return out;
}

/** True when a hero's skills that matter are all at the most its stars allow: stars come before more skill levels. */
export function capped(x: SkillHero): boolean {
  const lv = skillLevels(x)?.levels, cap = capOf(x);
  if (!lv || cap === undefined || cap >= 40) return false;
  const role = roleOf(x);
  return orderOf(x)
    .filter((s) => (s !== "auto" || role === "Carry") && s !== "support")
    .every((s) => lv[s] === undefined || lv[s] >= cap);
}

/** One hero of the squad: its skills in the order to level them, with their levels and where they come from. */
export function heroSkillField(x: SkillHero): APIEmbedField {
  const known = skillLevels(x), lv = known?.levels, cap = capOf(x);
  const role = roleOf(x);
  const name = [x.hero, role, x.stars !== undefined ? `${x.stars}★` : ""].filter(Boolean).join(" · ");
  const lines = orderOf(x).map((s, i) => {
    const level = s === "support" ? (supportOpen(x) ? " · Lv **1**" : " · unlocks at 8★") : lv ? ` · Lv **${lv[s] ?? "?"}**` : "";
    return `${i + 1}. ${skillName(x.hero, s)} (${SLOT_LABEL[s]})${level}`;
  });
  if (!lv) {
    lines.push("-# No skill levels seen yet: open this hero from the Hero roster and send its Skill tab.");
  } else if (known?.source === "battle") {
    lines.push(`-# Levels from battle reports${x.skillsSeen ? ` (${x.skillsSeen})` : ""}: the Skill tab from the Hero roster is more exact.`);
  } else if (known?.source === "both") {
    lines.push(`-# Skill tab of ${x.skillPageSeen}, raised where later battle reports show more.`);
  }
  if (lv && capped(x)) {
    lines.push(`-# Lv ${cap} is the most at ${x.stars ?? "these"}★: more stars before more skill levels.`);
  }  return { name, value: cut(lines.join("\n"), 1024) };
}

/** The Skills page of one squad: what to level next, then each hero in the order resources go to them. */
export function skillFields(squad: readonly SkillHero[]): APIEmbedField[] {
  const steps = nextSkills(squad);
  const fields: APIEmbedField[] = [];
  if (steps.length) {
    fields.push({
      name: "Level next",
      value: cut(steps.map((s, i) => `${i + 1}. **${s.hero}** · ${s.name} (${SLOT_LABEL[s.slot]}) Lv ${s.from} → ${s.to}`).join("\n"), 1024),
    });
  }
  const ordered = leadOrder(squad.map((x) => ({ hero: x.hero, role: roleOf(x) }))).map((l) => squad.find((x) => x.hero === l.hero)!);
  return [...fields, ...ordered.map(heroSkillField)];
}
