import { describe, expect, it } from "vitest";
import { isMastery, techAdvice } from "./tech.js";

const trees = [
  { tree: "Squad 1", percent: 92 },
  { tree: "Squad 2", percent: 5 },
  { tree: "Hero", percent: 41 },
  { tree: "Soldier", percent: 82 },
  { tree: "Elite Troop", percent: 30 },
  { tree: "Offensive Tactics", percent: 0 },
  { tree: "Warlock Mastery", percent: 0 },
  { tree: "Ranger Mastery", percent: 0 },
];

describe("tech advice", () => {
  it("before T10: Soldier up to the T10 node", () => {
    const a = techAdvice(trees, 9, "Warlock");
    expect(a.next.map((t) => t.tree)).toEqual(["Soldier"]);
    expect(a.later.map((t) => t.tree)).toEqual(expect.arrayContaining(["Elite Troop", "Hero"]));
  });

  it("after T10: Elite Troop to 80% first, everything else waits", () => {
    const a = techAdvice(trees, 10, "Warlock");
    expect(a.next).toEqual([{ tree: "Elite Troop", percent: 30, target: 80, why: expect.stringContaining("Morale") }]);
    expect(a.later.map((t) => t.tree)).toEqual(["Hero", "Warlock Mastery", "Offensive Tactics", "Squad 2", "Ranger Mastery"]);
    expect(a.side.map((t) => t.tree)).toEqual(["Squad 1"]);
  });

  it("with Elite Troop at 80%: Soldier and Hero; with Soldier there too: Hero, the mastery for Warlock, the tactics", () => {
    const at80 = trees.map((t) => (t.tree === "Elite Troop" ? { ...t, percent: 80 } : t));
    expect(techAdvice(at80.map((t) => (t.tree === "Soldier" ? { ...t, percent: 50 } : t)), 10, "Warlock").next.map((t) => t.tree)).toEqual(["Soldier", "Hero"]);
    expect(techAdvice(at80, 10, "Warlock").next.map((t) => t.tree)).toEqual(["Hero", "Warlock Mastery", "Offensive Tactics"]);
  });

  it("leaves the other factions' masteries for later", () => {
    expect(techAdvice(trees, 10, "Warlock").later.find((t) => t.tree === "Ranger Mastery")?.why).toBe("your main squad is Warlock");
  });

  it("knows the faction masteries", () => {
    expect(isMastery("Warlock Mastery")).toBe(true);
    expect(isMastery("Soldier")).toBe(false);
  });
});
