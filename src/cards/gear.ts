import type { APIEmbedField } from "discord.js";
import { z } from "zod";
import { cut, short } from "./format.js";

/**
 * The gear of a player's heroes, from the vault's Hero Gear tab (members/Gear.js): every piece seen on a hero,
 * followed from report to report, with what each hero wears against players (PvP) and against monsters (PvE).
 * The card shows it per hero, names the next star to buy, and suggests how to spread the known pieces over the
 * squads' heroes for either use. The rules of thumb come from player guides (knowledge base: Squad building).
 */

const num = z.number().optional().catch(undefined);
const str = z.coerce.string().optional().catch(undefined);

export const gearPiece = z.object({
  hero: z.string(),
  role: str,
  slot: z.string(),
  rarity: z.string(),
  level: num,
  stars: num,
  /** "PvP", "PvE" or "PvP, PvE": what the hero wore it for in the latest fight of that kind. */
  now: str,
  worn: str,
  last: str,
  fights: num,
  damage: num,
  taken: num,
  /** "Demon King Blight=3x1200000000; Players=2x5000000": fights with damage and their average, per opponent. */
  byOpponent: str,
});
export type GearPiece = z.infer<typeof gearPiece>;
export type GearUse = "PvP" | "PvE";

export const GEAR_SLOTS = ["Sword", "Gloves", "Armor", "Boots"] as const;
export type GearSlot = (typeof GEAR_SLOTS)[number];
const RANK: Record<string, number> = { R: 1, SR: 2, SSR: 3, UR: 4, MR: 5 };
/** A UR piece takes up to four stars; the fifth (red blueprints) makes it MR. */
const UR_STARS = 4;

/** Supports that mainly raise their allies' damage: they want gear like a damage dealer. */
const DAMAGE_SUPPORTS = new Set(["nicole", "stellar", "celia"]);

/**
 * The order in which a hero's slots pay off: damage dealers (and damage-raising supports) sword and gauntlets
 * first; tanks armor and boots; healing and shielding supports armor and boots, then gauntlets before sword.
 */
export function slotOrder(hero: string, role: string | undefined): readonly GearSlot[] {
  if (role === "Carry" || (role === "Support" && DAMAGE_SUPPORTS.has(hero.toLowerCase()))) return ["Sword", "Gloves", "Armor", "Boots"];
  if (role === "Tank") return ["Armor", "Boots", "Sword", "Gloves"];
  if (role === "Support") return ["Armor", "Boots", "Gloves", "Sword"];
  return GEAR_SLOTS;
}

/**
 * Who leads each faction's usual squad, first to last (main damage dealer, second, main tank, second, support):
 * the order resources go to. A hero not listed comes after these, by role and squad order.
 */
const LEAD = ["marlena", "zoya", "claire", "daskal", "lucius", "arthur", "harper", "cynthia", "red lady", "louis", "shadow", "bell", "annie", "joker", "ulfrid", "billy", "nicole"];
const ROLE_RANK: Record<string, number> = { Carry: 0, Tank: 1, Support: 2 };

/** The squad's heroes in the order resources go to them. */
export function leadOrder(heroes: readonly { hero: string; role?: string | undefined }[]): { hero: string; role?: string | undefined }[] {
  const lead = (h: string) => {
    const i = LEAD.indexOf(h.toLowerCase());
    return i < 0 ? 99 : i;
  };
  return heroes
    .map((h, i) => ({ ...h, i }))
    .sort((a, b) => (ROLE_RANK[a.role ?? ""] ?? 3) - (ROLE_RANK[b.role ?? ""] ?? 3) || lead(a.hero) - lead(b.hero) || a.i - b.i)
    .map(({ hero, role }) => ({ hero, role }));
}

/** "UR Lv 42 2★"; stars only on UR and MR pieces (anything else is a misreading). */
export function pieceText(p: Pick<GearPiece, "rarity" | "level" | "stars">): string {
  const stars = (p.rarity === "UR" || p.rarity === "MR") && p.stars ? `${p.stars}★` : "";
  return [p.rarity, p.level !== undefined ? `Lv ${p.level}` : "", stars].filter(Boolean).join(" ");
}

const wornFor = (p: GearPiece, use: GearUse) => (p.now ?? "").split(",").map((s) => s.trim()).includes(use);

export interface HeroSet {
  readonly hero: string;
  readonly role?: string | undefined;
  readonly PvP: Partial<Record<GearSlot, GearPiece>>;
  readonly PvE: Partial<Record<GearSlot, GearPiece>>;
}

/** Per hero, the set worn now against players and the one against monsters. */
export function heroSets(pieces: readonly GearPiece[]): Map<string, HeroSet> {
  const out = new Map<string, HeroSet>();
  for (const p of pieces) {
    const k = p.hero.toLowerCase();
    const x = out.get(k) ?? { hero: p.hero, role: p.role, PvP: {}, PvE: {} };
    const slot = p.slot as GearSlot;
    if (wornFor(p, "PvP")) x.PvP[slot] = p;
    if (wornFor(p, "PvE")) x.PvE[slot] = p;
    out.set(k, x);
  }
  return out;
}

const setText = (set: Partial<Record<GearSlot, GearPiece>>, only?: readonly GearSlot[]) =>
  GEAR_SLOTS.filter((s) => set[s] && (!only || only.includes(s)))
    .map((s) => `${s} ${pieceText(set[s]!)}`)
    .join(" · ");

/** The slots where a hero's PvE piece is not the PvP one. */
const swapped = (x: HeroSet) => GEAR_SLOTS.filter((s) => x.PvE[s] && x.PvP[s] !== x.PvE[s]);

/**
 * The Gear page: one field per usual squad, then the other heroes; per hero the PvP set, and the PvE pieces where
 * the hero swaps.
 */
export function gearFields(pieces: readonly GearPiece[], squads: readonly (readonly string[])[], labels: readonly string[] = []): APIEmbedField[] {
  const sets = heroSets(pieces);
  const heroLine = (x: HeroSet) => {
    const pvp = setText(x.PvP), sw = swapped(x);
    const head = `**${x.hero}**${x.role ? ` (${x.role})` : ""}`;
    if (!pvp) return `${head}\nPvE: ${setText(x.PvE)}`;
    if (!sw.length) return `${head}\n${pvp}`;
    return `${head}\nPvP: ${pvp}\nPvE: ${setText(x.PvE, sw)} (rest as PvP)`;
  };
  const fields: APIEmbedField[] = [];
  const shown = new Set<string>();
  squads.forEach((names, i) => {
    const lines = names.map((n) => sets.get(n.toLowerCase())).filter((x): x is HeroSet => !!x).map((x) => {
      shown.add(x.hero.toLowerCase());
      return heroLine(x);
    });
    if (lines.length) fields.push({ name: labels[i] ?? `Squad ${i + 1}`, value: cut(lines.join("\n"), 1024) });
  });
  const rest = [...sets.values()].filter((x) => !shown.has(x.hero.toLowerCase())).map(heroLine);
  if (rest.length) fields.push({ name: "Other heroes", value: cut(rest.slice(0, 6).join("\n"), 1024) });
  return fields;
}

/**
 * The next star to put blueprints into, for the first squad: through its heroes in lead order, each hero's first
 * two slots, every piece to 4 stars before the next; once all are there, the fifth star (MR) in the same order.
 * A slot without a UR piece first needs one.
 */
export function nextStar(pieces: readonly GearPiece[], squad: readonly string[]): string | undefined {
  const sets = heroSets(pieces);
  const order = leadOrder(squad.map((h) => ({ hero: h, role: sets.get(h.toLowerCase())?.role })));
  const steps = order.flatMap((h) => slotOrder(h.hero, h.role).slice(0, 2).map((slot) => ({ ...h, slot })));
  const piece = (h: string, slot: GearSlot) => {
    const x = sets.get(h.toLowerCase());
    return x?.PvP[slot] ?? x?.PvE[slot];
  };
  for (const s of steps) {
    const p = piece(s.hero, s.slot);
    if (!p) continue;
    if (p.rarity !== "UR" && p.rarity !== "MR") return `${s.hero}'s ${s.slot.toLowerCase()} is ${p.rarity}: forge a UR one first (it takes stars from Lv 10).`;
    if (p.rarity === "UR" && (p.stars ?? 0) < UR_STARS) {
      if ((p.level ?? 0) < 10) return `${s.hero}'s ${s.slot.toLowerCase()} ${pieceText(p)}: reinforce it to Lv 10, then it takes stars.`;
      return `${s.hero}'s ${s.slot.toLowerCase()} ${pieceText(p)} → ${(p.stars ?? 0) + 1}★`;
    }
  }
  for (const s of steps) {
    const p = piece(s.hero, s.slot);
    if (p?.rarity === "UR") return `${s.hero}'s ${s.slot.toLowerCase()} ${pieceText(p)} → MR (5th star, red blueprints)`;
  }
  return undefined;
}

/** "Demon King Blight=3x1200000000; Players=2x5000000" -> {opponent: {fights, damage}}. */
export function byOpponent(text: string | undefined): Map<string, { fights: number; damage: number }> {
  const out = new Map<string, { fights: number; damage: number }>();
  for (const part of (text ?? "").split(";")) {
    const m = /^\s*(.+?)=(\d+)x(\d+)\s*$/.exec(part);
    if (m) out.set(m[1]!, { fights: Number(m[2]), damage: Number(m[3]) });
  }
  return out;
}

/**
 * What the reports showed, set against set: for each hero who swaps pieces between PvP and PvE, the damage with
 * each set against the same opponent (a carry), or the damage taken (a tank). The fights with a set are those of
 * the pieces it does not share with the other. Supports are not compared; only a difference over 5% counts.
 */
export function setEvidence(pieces: readonly GearPiece[]): string[] {
  const out: string[] = [];
  for (const x of heroSets(pieces).values()) {
    const sw = swapped(x).filter((s) => x.PvP[s]);
    if (!sw.length || (x.role !== "Carry" && x.role !== "Tank")) continue;
    const a = x.PvP[sw[0]!]!, b = x.PvE[sw[0]!]!;
    const diff = `${setText(x.PvE, sw)} instead of ${setText(x.PvP, sw)}`;
    if (x.role === "Carry") {
      const oa = byOpponent(a.byOpponent), ob = byOpponent(b.byOpponent);
      for (const [opp, y] of ob) {
        const z2 = oa.get(opp);
        if (!z2 || !y.damage || !z2.damage || Math.abs(y.damage - z2.damage) / Math.min(y.damage, z2.damage) <= 0.05) continue;
        const pve = y.damage > z2.damage;
        const pct = Math.round(((pve ? y.damage / z2.damage : z2.damage / y.damage) - 1) * 100);
        out.push(`${x.hero} dealt ${pct}% more against ${opp} with the ${pve ? "PvE" : "PvP"} set (${diff}): ${short(y.damage)} vs ${short(z2.damage)} on average, ${y.fights} and ${z2.fights} fights.`);
        break;
      }
    } else if (a.taken && b.taken && Math.abs(a.taken - b.taken) / Math.min(a.taken, b.taken) > 0.05) {
      const pve = b.taken > a.taken;
      out.push(`${x.hero} held out against ${Math.round(((pve ? b.taken / a.taken : a.taken / b.taken) - 1) * 100)}% more damage with the ${pve ? "PvE" : "PvP"} set (${diff}).`);
    }
  }
  return out;
}

/**
 * How good a piece is for a use: rarity first, then level and stars. Against monsters an SSR piece also carries
 * its monster bonus, which grows at Lv.10, 20 and 30, so a Lv.30 SSR piece comes before any UR piece there;
 * against players that bonus counts for nothing.
 */
export function pieceScore(p: GearPiece, use: GearUse): number {
  const stars = p.rarity === "UR" || p.rarity === "MR" ? (p.stars ?? 0) : 0;
  const base = (RANK[p.rarity] ?? 0) * 100 + (p.level ?? 0) + stars * 5;
  const monster = use === "PvE" && p.rarity === "SSR" ? 80 * Math.min(3, Math.floor((p.level ?? 0) / 10)) : 0;
  return base + monster;
}

export interface GearMove {
  readonly hero: string;
  readonly role: string;
  readonly piece?: GearPiece;
  /** Who wears that piece now, when it is another hero. */
  readonly from?: string;
}

/**
 * How to spread the known pieces over the squads' heroes for a use. Per slot, the heroes in the order that slot
 * matters to them (slotOrder; then lead order, then squad order); the pieces from best to worst (pieceScore).
 * Pieces known are the ones some hero wears now, for either use. Per hero: [{slot, move}].
 */
export function optimizeGear(pieces: readonly GearPiece[], squadHeroes: readonly string[], use: GearUse): Map<string, { slot: GearSlot; move: GearMove }[]> {
  const sets = heroSets(pieces);
  const roleOf = (h: string) => sets.get(h.toLowerCase())?.role ?? "";
  const led = leadOrder(squadHeroes.map((h) => ({ hero: h, role: roleOf(h) }))).map((h) => h.hero);
  const out = new Map<string, { slot: GearSlot; move: GearMove }[]>(squadHeroes.map((h) => [h, []]));
  for (const slot of GEAR_SLOTS) {
    const ranked = pieces
      .filter((p) => p.slot === slot && (p.now ?? "") !== "")
      .sort((a, b) => pieceScore(b, use) - pieceScore(a, use) || (b.last ?? "").localeCompare(a.last ?? ""));
    const heroes = [...squadHeroes].sort(
      (a, b) => slotOrder(a, roleOf(a)).indexOf(slot) - slotOrder(b, roleOf(b)).indexOf(slot) || led.indexOf(a) - led.indexOf(b),
    );
    heroes.forEach((h, i) => {
      const piece = ranked[i];
      const move: GearMove = { hero: h, role: roleOf(h), ...(piece ? { piece } : {}), ...(piece && piece.hero.toLowerCase() !== h.toLowerCase() ? { from: piece.hero } : {}) };
      out.get(h)!.push({ slot, move });
    });
  }
  return out;
}

/** The fields of the optimized gear: per hero of the first squads, what to wear in each slot and where it comes from. */
export function optimizeFields(pieces: readonly GearPiece[], squads: readonly (readonly string[])[], use: GearUse, labels: readonly string[] = []): APIEmbedField[] {
  const heroes = squads.flat();
  const plan = optimizeGear(pieces, heroes, use);
  return squads.flatMap((names, i) => {
    const lines = names.map((h) => {
      const slots = plan.get(h) ?? [];
      const role = slots[0]?.move.role;
      const parts = slots.map(({ slot, move }) =>
        move.piece ? `${slot} ${pieceText(move.piece)}${move.from ? ` (from ${move.from})` : ""}` : `${slot}: none known`,
      );
      return `**${h}**${role ? ` (${role})` : ""}\n${parts.join(" · ")}`;
    });
    return lines.length ? [{ name: labels[i] ?? `Squad ${i + 1}`, value: cut(lines.join("\n"), 1024) }] : [];
  });
}
