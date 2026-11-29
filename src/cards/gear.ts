import type { APIEmbedField } from "discord.js";
import { z } from "zod";
import { cut, short } from "./format.js";

/**
 * The gear of a player's heroes, from the vault's Hero Gear tab (members/Gear.js): every piece seen on a hero,
 * followed from report to report, with what each hero wears against players (PvP) and against monsters (PvE).
 * The card shows it per slot, and suggests how to spread the known pieces over the squads' heroes for either.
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

export const GEAR_SLOTS = ["Sword", "Armor", "Gloves", "Boots"] as const;
const RANK: Record<string, number> = { R: 1, SR: 2, SSR: 3, UR: 4, MR: 5 };

/** "UR 42 2★" */
export function pieceText(p: Pick<GearPiece, "rarity" | "level" | "stars">): string {
  return [p.rarity, p.level !== undefined ? `Lv ${p.level}` : "", p.stars ? `${p.stars}★` : ""].filter(Boolean).join(" ");
}

const wornFor = (p: GearPiece, use: GearUse) => (p.now ?? "").split(",").map((s) => s.trim()).includes(use);

/** Per slot and hero, the piece worn now for PvP and for PvE (the same piece when the hero did not swap). */
export function wornNow(pieces: readonly GearPiece[]): Map<string, Map<string, { PvP?: GearPiece; PvE?: GearPiece }>> {
  const out = new Map<string, Map<string, { PvP?: GearPiece; PvE?: GearPiece }>>();
  for (const p of pieces) {
    const bySlot = out.get(p.slot) ?? new Map<string, { PvP?: GearPiece; PvE?: GearPiece }>();
    const x = bySlot.get(p.hero) ?? {};
    if (wornFor(p, "PvP")) x.PvP = p;
    if (wornFor(p, "PvE")) x.PvE = p;
    bySlot.set(p.hero, x);
    out.set(p.slot, bySlot);
  }
  return out;
}

/**
 * The Gear page: one field per slot, a line per hero (the squads' heroes in order first): the piece worn against
 * players and the one against monsters, once when it is the same.
 */
export function gearFields(pieces: readonly GearPiece[], squadHeroes: readonly string[]): APIEmbedField[] {
  const now = wornNow(pieces);
  const order = (h: string) => {
    const i = squadHeroes.findIndex((s) => s.toLowerCase() === h.toLowerCase());
    return i < 0 ? 999 : i;
  };
  return GEAR_SLOTS.flatMap((slot) => {
    const heroes = [...(now.get(slot) ?? new Map()).entries()]
      .filter(([, x]) => x.PvP || x.PvE)
      .sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b));
    const lines = heroes.map(([hero, x]) => {
      if (x.PvP && x.PvE && x.PvP === x.PvE) return `**${hero}** · ${pieceText(x.PvP)}`;
      return `**${hero}** · ${[x.PvP && `PvP ${pieceText(x.PvP)}`, x.PvE && `PvE ${pieceText(x.PvE)}`].filter(Boolean).join(" · ")}`;
    });
    return lines.length ? [{ name: slot, value: cut(lines.join("\n"), 1024) }] : [];
  });
}

/**
 * How good a piece is for a use, before what the reports showed: rarity first, then level and stars. Against
 * monsters an SSR piece also carries its monster bonus, which grows at Lv.10, 20 and 30, so a Lv.30 SSR piece
 * comes before any UR piece there; against players that bonus counts for nothing.
 */
export function pieceScore(p: GearPiece, use: GearUse): number {
  const base = (RANK[p.rarity] ?? 0) * 100 + (p.level ?? 0) + (p.stars ?? 0) * 5;
  const monster = use === "PvE" && p.rarity === "SSR" ? 80 * Math.min(3, Math.floor((p.level ?? 0) / 10)) : 0;
  return base + monster;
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

/** What a hero is there for, and so which slots matter most for them: tanks hold the line, carries deal damage. */
const SLOT_ROLES: Record<string, readonly string[]> = {
  Sword: ["Carry", "Tank", "Support"],
  Gloves: ["Carry", "Tank", "Support"],
  Armor: ["Tank", "Carry", "Support"],
  Boots: ["Tank", "Carry", "Support"],
};

export interface Evidence {
  readonly better: GearPiece;
  readonly worse: GearPiece;
  readonly text: string;
}

/**
 * What the reports showed about two pieces of one slot on the same hero, in fights of that use: a carry's
 * damage against the same opponent, a tank's damage taken (more taken before falling is better). Support heroes
 * have too many different jobs to compare. Only a difference of more than 5% counts.
 */
export function gearEvidence(pieces: readonly GearPiece[], use: GearUse): Evidence[] {
  const out: Evidence[] = [];
  const fits = (o: string) => (use === "PvP" ? o === "Players" : o !== "Players");
  const groups = new Map<string, GearPiece[]>();
  for (const p of pieces) groups.set(`${p.hero}|${p.slot}`, [...(groups.get(`${p.hero}|${p.slot}`) ?? []), p]);
  for (const list of groups.values()) {
    const role = list[0]?.role;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]!, b = list[j]!;
        if (role === "Carry") {
          const oa = byOpponent(a.byOpponent), ob = byOpponent(b.byOpponent);
          for (const [opp, x] of oa) {
            const y = ob.get(opp);
            if (!fits(opp) || !y || !x.damage || !y.damage || Math.abs(x.damage - y.damage) / Math.min(x.damage, y.damage) <= 0.05) continue;
            const [better, worse, hi, lo] = x.damage > y.damage ? [a, b, x, y] : [b, a, y, x];
            out.push({
              better,
              worse,
              text: `${a.hero} dealt ${Math.round((hi.damage / lo.damage - 1) * 100)}% more against ${opp} with ${a.slot.toLowerCase()} ${pieceText(better)} than with ${pieceText(worse)} (${hi.fights} and ${lo.fights} fights, ${short(hi.damage)} and ${short(lo.damage)} on average).`,
            });
            break;
          }
        } else if (role === "Tank") {
          const worn = (p: GearPiece) => (p.worn ?? "").includes(use);
          if (!worn(a) || !worn(b) || !a.taken || !b.taken || Math.abs(a.taken - b.taken) / Math.min(a.taken, b.taken) <= 0.05) continue;
          const [better, worse] = a.taken > b.taken ? [a, b] : [b, a];
          out.push({
            better,
            worse,
            text: `${a.hero} took ${Math.round((better.taken! / worse.taken! - 1) * 100)}% more damage before the end of a fight with ${a.slot.toLowerCase()} ${pieceText(better)} than with ${pieceText(worse)}.`,
          });
        }
      }
    }
  }
  return out;
}

export interface GearMove {
  readonly hero: string;
  readonly role: string;
  readonly piece?: GearPiece;
  /** Who wears that piece for this use now, when it is another hero. */
  readonly from?: string;
}

/**
 * How to spread the known pieces over the squads' heroes for a use: per slot, the heroes in the order that slot
 * matters to them (Sword and Gloves: carries, then tanks, then supports; Armor and Boots: tanks first), each
 * squad in its order; the pieces from best to worst (pieceScore, then what the reports showed, gearEvidence).
 * Pieces known are the ones some hero wears now, for either use.
 */
export function optimizeGear(pieces: readonly GearPiece[], squadHeroes: readonly string[], use: GearUse): { slots: Map<string, GearMove[]>; evidence: Evidence[] } {
  const evidence = gearEvidence(pieces, use);
  const roleOf = new Map(pieces.map((p) => [p.hero.toLowerCase(), p.role ?? ""]));
  const slots = new Map<string, GearMove[]>();
  for (const slot of GEAR_SLOTS) {
    const known = pieces.filter((p) => p.slot === slot && (p.now ?? "") !== "");
    const score = new Map(known.map((p) => [p, pieceScore(p, use)]));
    // what the reports showed wins over the rule of thumb
    for (const e of evidence) {
      const b = score.get(e.better), w = score.get(e.worse);
      if (b !== undefined && w !== undefined && b <= w) score.set(e.better, w + 1);
    }
    const ranked = [...known].sort((a, b) => score.get(b)! - score.get(a)! || (b.last ?? "").localeCompare(a.last ?? ""));
    const roles = SLOT_ROLES[slot]!;
    const heroes = squadHeroes
      .map((h, i) => ({ hero: h, role: roleOf.get(h.toLowerCase()) ?? "", i }))
      .sort((a, b) => (roles.indexOf(a.role) + 1 || 9) - (roles.indexOf(b.role) + 1 || 9) || a.i - b.i);
    slots.set(
      slot,
      heroes.map((h, i) => {
        const piece = ranked[i];
        const wearer = piece?.hero;
        return { hero: h.hero, role: h.role, ...(piece ? { piece } : {}), ...(wearer && wearer.toLowerCase() !== h.hero.toLowerCase() ? { from: wearer } : {}) };
      }),
    );
  }
  return { slots, evidence };
}

/** The fields of the optimized gear: per slot, who should wear what, and where it comes from. */
export function optimizeFields(pieces: readonly GearPiece[], squadHeroes: readonly string[], use: GearUse): APIEmbedField[] {
  const { slots, evidence } = optimizeGear(pieces, squadHeroes, use);
  const fields: APIEmbedField[] = [];
  for (const [slot, moves] of slots) {
    const lines = moves.map((m) => {
      const who = `**${m.hero}**${m.role ? ` (${m.role})` : ""}`;
      if (!m.piece) return `${who}: no other piece known`;
      return `${who}: ${pieceText(m.piece)}${m.from ? ` · from ${m.from}` : " · keep"}`;
    });
    if (lines.length) fields.push({ name: slot, value: cut(lines.join("\n"), 1024) });
  }
  if (evidence.length) fields.push({ name: "What the reports showed", value: cut(evidence.map((e) => `- ${e.text}`).join("\n"), 1024) });
  return fields;
}
