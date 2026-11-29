import { describe, expect, it } from "vitest";
import { isMastery, techAdvice } from "./tech.js";

describe("tech advice", () => {
  it("finishes the cheap squad trees first and leaves Hero for last", () => {
    const a = techAdvice([
      { tree: "Squad 1", percent: 92 },
      { tree: "Hero", percent: 10 },
      { tree: "Soldier", percent: 50 },
      { tree: "Elite Troop", percent: 20 },
    ]);
    expect(a.next.map((t) => t.tree)).toEqual(["Squad 1", "Soldier", "Elite Troop"]);
    expect(a.later.map((t) => t.tree)).toEqual(["Hero"]);
  });

  it("warns about Squad 2 and 3 once they are started", () => {
    expect(techAdvice([{ tree: "Squad 3", percent: 5 }, { tree: "Squad 2", percent: 0 }]).later.map((t) => t.tree)).toEqual(["Squad 3"]);
  });

  it("names tactics only once started, and Hero when nothing else is left", () => {
    const a = techAdvice([{ tree: "Offensive Tactics", percent: 0 }, { tree: "Defensive Tactics", percent: 9 }, { tree: "Hero", percent: 40 }]);
    expect(a.next.map((t) => t.tree)).toEqual(["Defensive Tactics"]);
    expect(techAdvice([{ tree: "Hero", percent: 40 }]).next.map((t) => t.tree)).toEqual(["Hero"]);
  });

  it("knows the faction masteries", () => {
    expect(isMastery("Warlock Mastery")).toBe(true);
    expect(isMastery("Soldier")).toBe(false);
  });
});
