/**
 * Where a player should put research time and resources next, from the research trees seen in reports (Tech
 * windows), the troop tier and the main squad's faction. The order follows player guides (knowledge base:
 * Research priorities):
 * - Before T10: Soldier, up to the node that opens T10 troops.
 * - After T10: first Elite Troop up to 80% (Morale maxed), nothing else before it; then Soldier to at least 80%,
 *   together with Hero; then the Mastery for the faction the main squad uses, and both Tactics trees.
 * - Squad 1 and 4 give the bonuses of Squad 2 and 3 for far less: cheap side goals; Squad 2 and 3 can wait.
 * - Masteries for the other two factions are not worth it.
 */

export interface TechTree {
  readonly tree: string;
  readonly percent: number;
}

export interface TechStep {
  readonly tree: string;
  readonly percent: number;
  readonly target?: number;
  readonly why: string;
}

export interface TechAdvice {
  /** Up to three trees to research next, the first first. */
  readonly next: TechStep[];
  /** Cheap trees to fill gaps with. */
  readonly side: TechStep[];
  /** Trees to leave for now, with why. */
  readonly later: TechStep[];
}

const FACTIONS = ["Warrior", "Ranger", "Warlock"];
export const isMastery = (tree: string): boolean => /mastery/i.test(tree);

/**
 * `tier`: the highest troop tier seen (10 for T10), undefined when no report showed it; `faction`: the main
 * squad's faction, if known.
 */
export function techAdvice(trees: readonly TechTree[], tier: number | undefined, faction: string | undefined): TechAdvice {
  const at = new Map(trees.map((t) => [t.tree, t.percent]));
  const open = (tree: string, target = 100) => {
    const p = at.get(tree);
    return p !== undefined && p < target ? p : undefined;
  };
  const next: TechStep[] = [], side: TechStep[] = [], later: TechStep[] = [];
  const step = (list: TechStep[], tree: string, why: string, target?: number) => {
    const p = open(tree, target ?? 100);
    if (p !== undefined) list.push({ tree, percent: p, ...(target ? { target } : {}), why });
  };
  const mastery = faction ? `${faction} Mastery` : undefined;

  if (tier !== undefined && tier < 10) {
    step(next, "Soldier", "up to the node that opens T10 troops, the biggest step for every fight");
    step(later, "Elite Troop", "the first goal once you have T10", 80);
    step(later, "Hero", "after T10, together with Soldier");
  } else {
    const elite = open("Elite Troop", 80), soldier = open("Soldier", 80);
    if (elite !== undefined) {
      step(next, "Elite Troop", "the first goal after T10, with Morale maxed; nothing else before it", 80);
      step(later, "Soldier", "next, once Elite Troop is at 80%", 80);
      step(later, "Hero", "next, once Elite Troop is at 80%");
    } else if (soldier !== undefined) {
      step(next, "Soldier", "helps every faction; the second goal after Elite Troop", 80);
      step(next, "Hero", "goes with Soldier: it strengthens your heroes and squads");
    } else {
      step(next, "Hero", "keep it going: it strengthens your heroes and squads");
      if (mastery) step(next, mastery, `the one for your main squad (${faction})`);
      step(next, "Offensive Tactics", "more troop strength in every fight");
      step(next, "Defensive Tactics", "fewer losses in every fight");
    }
    if (elite !== undefined || soldier !== undefined) {
      if (mastery) step(later, mastery, "once Elite Troop and Soldier are at 80%");
      step(later, "Offensive Tactics", "once Elite Troop and Soldier are at 80%");
      step(later, "Defensive Tactics", "once Elite Troop and Soldier are at 80%");
    }
  }
  step(side, "Squad 1", "the same bonuses as Squad 2 and 3 for far less");
  step(side, "Squad 4", "the same bonuses as Squad 2 and 3 for far less");
  for (const tree of ["Squad 2", "Squad 3"]) {
    const p = at.get(tree);
    if (p !== undefined && p > 0 && p < 100) later.push({ tree, percent: p, why: "the same bonuses as Squad 1 and 4 at a far higher price" });
  }
  if (faction) {
    for (const f of FACTIONS.filter((x) => x !== faction)) {
      const p = at.get(`${f} Mastery`);
      if (p !== undefined && p < 100) later.push({ tree: `${f} Mastery`, percent: p, why: `your main squad is ${faction}` });
    }
  }
  return { next: next.slice(0, 3), side, later };
}
