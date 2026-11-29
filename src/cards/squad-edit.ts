/**
 * Changing a player's squads on the card: the order of the squads, and one hero for another. A player has every
 * hero once, so a hero that is in another squad swaps places with the one it replaces. Squads are lists of hero
 * names, in squad order; nothing here talks to Discord or the sheets.
 */

export type Squads = readonly (readonly string[])[];

/** Squad `n` (1-based) one place up: it trades places with the one above it. */
export function moveUp(squads: Squads, n: number): string[][] {
  const out = squads.map((s) => [...s]);
  if (n < 2 || n > out.length) return out;
  [out[n - 2], out[n - 1]] = [out[n - 1]!, out[n - 2]!];
  return out;
}

/**
 * `hero` in at squad `squad` (1-based), slot `pos` (0-based). When `hero` is in another slot already, the hero
 * that was at the slot goes there instead.
 */
export function putHero(squads: Squads, squad: number, pos: number, hero: string): string[][] {
  const out = squads.map((s) => [...s]);
  const target = out[squad - 1];
  if (!target || pos < 0 || pos >= target.length) return out;
  const was = target[pos]!;
  const same = (a: string) => a.toLowerCase() === hero.toLowerCase();
  out.forEach((s, i) => s.forEach((h, j) => { if (same(h) && !(i === squad - 1 && j === pos)) s[j] = was; }));
  target[pos] = hero;
  return out;
}

/** Which squad a hero is in (1-based), 0 when none. */
export function squadOfHero(squads: Squads, hero: string): number {
  return squads.findIndex((s) => s.some((h) => h.toLowerCase() === hero.toLowerCase())) + 1;
}

// ---------- the ids of the card's buttons and menus ----------

/** Page buttons: "pc:<page>:<player>"; the Gear page's menu "pcview" (the page is the value). The squad editor: "pcedit", "pcup:<n>", "pcpick", "pcput:<squad>.<pos>", "pcswap:<squad>.<pos>|<hero>", "pcback". */
export const CARD_IDS = { page: "pc", view: "pcview", edit: "pcedit", up: "pcup", pick: "pcpick", put: "pcput", swap: "pcswap", back: "pcback" } as const;
export type CardIdKind = keyof typeof CARD_IDS;

/** A component id: kind, an optional argument and the player's name (Discord allows 100 characters). */
export function cardId(kind: CardIdKind, player: string, arg = ""): string {
  return `${CARD_IDS[kind]}:${arg}:${player}`.slice(0, 100);
}

export function readCardId(id: string): { kind: CardIdKind; arg: string; player: string } | undefined {
  const m = /^([a-z]+):([^:]*):(.+)$/s.exec(id);
  if (!m) return undefined;
  const kind = (Object.keys(CARD_IDS) as CardIdKind[]).find((k) => CARD_IDS[k] === m[1]);
  return kind ? { kind, arg: m[2]!, player: m[3]! } : undefined;
}
