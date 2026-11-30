/**
 * The Raven of a player as the card shows it: its gear pieces by name, its epigraphs told apart, and what to star
 * next. From the reports' Lineup tab (stats/BotActions.js, botRaven_). Rules of thumb from player guides
 * (knowledge base: Raven, Raven Epigraphs).
 */

/** The two set pieces (the mask and the cloak), whose levels the card prints bold. */
const SET_PIECE = /mask|cloak/i;

/**
 * The Raven Gear pieces as the sheet names them, upper row then lower row ([{piece, level}], eight in all) ->
 * four lines with the upper and the lower row side by side; the set pieces' levels bold.
 */
export function ravenGearLines(pieces: readonly { piece: string; level: string }[] | undefined): string {
  const list = pieces ?? [];
  if (!list.length) return "";
  const cell = (i: number) => {
    const x = list[i];
    if (!x?.level) return "";
    return SET_PIECE.test(x.piece) ? `${x.piece} **${x.level}**` : `${x.piece} ${x.level}`;
  };
  const half = Math.ceil(list.length / 2);
  return Array.from({ length: half }, (_, i) => [cell(i), cell(i + half)].filter(Boolean).join(" · ")).filter(Boolean).join("\n");
}

/** Every this many evolve levels the Raven opens its next evolve stage (one more preset, an amplify effect). */
export const EVOLVE_STAGE = 150;
export const nextStage = (evolve: number): number => (Math.floor(evolve / EVOLVE_STAGE) + 1) * EVOLVE_STAGE;

const RARITY: Record<string, string> = { yellow: "UR", orange: "UR", gold: "UR", red: "UR", purple: "SSR", violet: "SSR", blue: "SR", green: "R" };
const SLOTS = ["Initiative", "Attack", "Support", "Defense"] as const;
export type EpigraphSlot = (typeof SLOTS)[number];
const FACTIONS = ["Warrior", "Ranger", "Warlock"];

export interface Epigraph {
  readonly rarity: string;
  readonly stars: number;
  readonly faction?: string;
  readonly slot?: EpigraphSlot;
}

/** "orange 4 Warlock Initiative/purple 3/..." -> one epigraph per slot (older reports name colour and stars only). */
export function readEpigraphs(text: string | undefined): Epigraph[] {
  return (text ?? "")
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const words = s.split(/\s+/);
      const colour = (words[0] ?? "").toLowerCase();
      const stars = Number(words.find((w) => /^\d$/.test(w)) ?? 0);
      const faction = FACTIONS.find((f) => words.some((w) => w.toLowerCase() === f.toLowerCase()));
      const slot = SLOTS.find((x) => words.some((w) => w.toLowerCase() === x.toLowerCase()));
      return { rarity: RARITY[colour] ?? colour, stars, ...(faction ? { faction } : {}), ...(slot ? { slot } : {}) };
    });
}

/** Guides star the epigraphs in this order, each to 2 stars first: less damage taken, more damage, the Raven, the tanks. */
const STAR_ORDER: readonly EpigraphSlot[] = ["Initiative", "Support", "Attack", "Defense"];
const FIRST_GOAL = 2;

/**
 * The epigraph lines of the Raven page, and the next one to star: slot, rarity, faction and stars, a warning when
 * the faction is not the squad's, a note on SSR ones (a UR one of that slot replaces it).
 */
export function epigraphLines(list: readonly Epigraph[], squadFaction: string | undefined): { lines: string[]; next?: string } {
  const lines = list.map((e, i) => {
    const head = e.slot ?? `Epigraph ${i + 1}`;
    const what = [e.rarity, e.faction, e.stars ? `${e.stars}★` : ""].filter(Boolean).join(" ");
    const notes = [
      squadFaction && e.faction && e.faction !== squadFaction ? `a ${e.faction} epigraph in a ${squadFaction} squad` : "",
      e.rarity === "SSR" ? "replace with the UR one when you have it" : "",
    ].filter(Boolean);
    return `${head}: ${what}${notes.length ? ` · ${notes.join(" · ")}` : ""}`;
  });
  const bySlot = new Map(list.filter((e) => e.slot).map((e) => [e.slot!, e]));
  let next: string | undefined;
  if (bySlot.size) {
    const low = (goal: number) => STAR_ORDER.find((s) => bySlot.has(s) && bySlot.get(s)!.stars < goal);
    const first = low(FIRST_GOAL);
    const lowest = Math.min(...[...bySlot.values()].map((e) => e.stars));
    const slot = first ?? (lowest < 5 ? low(lowest + 1) : undefined);
    if (slot) next = `${slot} epigraph to ${bySlot.get(slot)!.stars + 1}★`;
  }
  return { lines, ...(next ? { next } : {}) };
}
