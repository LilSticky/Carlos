/**
 * Where a player should put research time and resources next, from the research trees seen in reports (Tech
 * windows). Rules of thumb from what is known about the game's research:
 * - Squad 1 and Squad 4 give the same bonuses as Squad 2 and Squad 3 for far less, so finish those two and
 *   leave the others.
 * - Soldier holds the node that opens the next troop tier (T10), the biggest step a fight can get.
 * - Hero research costs the most per point of Might: last.
 * - The faction masteries are not in the game yet; they are left out.
 */

export interface TechTree {
  readonly tree: string;
  readonly percent: number;
}

export interface TechAdvice {
  /** Up to three trees to research next, the first first, each with why. */
  readonly next: { tree: string; percent: number; why: string }[];
  /** Trees not worth the resources now, with why. */
  readonly later: { tree: string; percent: number; why: string }[];
}

const MASTERY = /mastery/i;

/** The trees in the order they pay off, with why. */
const ORDER: readonly { tree: string; why: string }[] = [
  { tree: "Squad 1", why: "the cheapest squad bonuses there are" },
  { tree: "Squad 4", why: "the same bonuses as Squad 2 and 3 for far less" },
  { tree: "Soldier", why: "opens the next troop tier (T10), the biggest step in a fight" },
  { tree: "Elite Troop", why: "makes every soldier you field stronger" },
  { tree: "Offensive Tactics", why: "more damage in every fight" },
  { tree: "Defensive Tactics", why: "fewer losses in every fight" },
  { tree: "Hero", why: "costs the most per point of Might, so it comes last" },
];

export function techAdvice(trees: readonly TechTree[]): TechAdvice {
  const at = new Map(trees.map((t) => [t.tree, t.percent]));
  const next: TechAdvice["next"] = [];
  const later: TechAdvice["later"] = [];
  for (const o of ORDER) {
    const percent = at.get(o.tree);
    if (percent === undefined || percent >= 100) continue;
    // tactics nobody has started yet open later in the game: name them only once they are started
    if (/tactics/i.test(o.tree) && percent === 0) continue;
    if (next.length < 3 && (o.tree !== "Hero" || next.length === 0)) next.push({ tree: o.tree, percent, why: o.why });
    else if (o.tree === "Hero") later.push({ tree: o.tree, percent, why: o.why });
  }
  for (const tree of ["Squad 2", "Squad 3"]) {
    const percent = at.get(tree);
    if (percent !== undefined && percent > 0 && percent < 100) {
      later.push({ tree, percent, why: "the same bonuses as Squad 1 and 4 at a far higher price" });
    }
  }
  return { next, later };
}

/** Whether a tree is one of the faction masteries (not in the game yet). */
export const isMastery = (tree: string): boolean => MASTERY.test(tree);
