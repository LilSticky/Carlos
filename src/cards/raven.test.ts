import { describe, expect, it } from "vitest";
import { epigraphLines, nextStage, ravenGearLines, readEpigraphs } from "./raven.js";

describe("the Raven page", () => {
  it("names the gear pieces in two columns, the Mask's and Cloak's levels bold", () => {
    // the sheet names the pieces; these stand in for them
    const names = ["Top A", "Top B", "Top C", "Top Mask", "Low A", "Low B", "Low C", "Low Cloak"];
    const levels = ["7", "7", "7", "8", "6", "6", "6", "5"];
    expect(ravenGearLines(names.map((piece, i) => ({ piece, level: levels[i]! })))).toBe(
      "Top A 7 · Low A 6\nTop B 7 · Low B 6\nTop C 7 · Low C 6\nTop Mask **8** · Low Cloak **5**",
    );
    expect(ravenGearLines([])).toBe("");
  });

  it("puts the next evolve stage at the next multiple of 150", () => {
    expect(nextStage(120)).toBe(150);
    expect(nextStage(150)).toBe(300);
  });

  it("tells the epigraphs apart and warns about another faction", () => {
    const list = readEpigraphs("orange 3 Warlock Initiative/yellow 2 Warlock Attack/purple 2 Warlock Support/orange 1 Ranger Defense");
    const { lines, next } = epigraphLines(list, "Warlock");
    expect(lines).toEqual([
      "Initiative: UR Warlock 3★",
      "Attack: UR Warlock 2★",
      "Support: SSR Warlock 2★ · replace with the UR one when you have it",
      "Defense: UR Ranger 1★ · a Ranger epigraph in a Warlock squad",
    ]);
    // every slot to 2★ first, in the order Initiative, Support, Attack, Defense
    expect(next).toBe("Defense epigraph to 2★");
  });

  it("reads older reports with colour and stars only", () => {
    expect(epigraphLines(readEpigraphs("orange 3/purple 4"), "Warlock")).toEqual({
      lines: ["Epigraph 1: UR 3★", "Epigraph 2: SSR 4★ · replace with the UR one when you have it"],
    });
  });
});
