import { describe, expect, it } from "vitest";
import { cardId, moveSquad, putHero, readCardId, squadOfHero } from "./squad-edit.js";

const squads = [
  ["A1", "A2", "A3"],
  ["B1", "B2"],
  ["C1"],
];

describe("squad edits", () => {
  it("moves a squad to any number, swapping with the squad that had it", () => {
    expect(moveSquad([1, 2, 4], 2, 2)).toEqual([1, 4, 2]); // squad 4 to 2: squad 2 takes 4
    expect(moveSquad([1, 2, 4], 0, 3)).toEqual([3, 2, 4]); // an empty number: nobody swaps
    expect(moveSquad([0, 2, 0], 0, 2)).toEqual([2, 0, 0]); // the old Squad 2 becomes Squad ?
    expect(moveSquad([0, 2], 1, 2)).toEqual([0, 2]); // already there
    expect(squads[0]).toEqual(["A1", "A2", "A3"]); // never changes what it was given
  });

  it("puts a hero in that is in no squad", () => {
    expect(putHero(squads, 1, 1, "X1")).toEqual([["A1", "X1", "A3"], ["B1", "B2"], ["C1"]]);
  });

  it("swaps two heroes when the new one is in another squad", () => {
    expect(putHero(squads, 1, 0, "c1")).toEqual([["c1", "A2", "A3"], ["B1", "B2"], ["A1"]]);
    expect(putHero(squads, 1, 0, "A3")).toEqual([["A3", "A2", "A1"], ["B1", "B2"], ["C1"]]);
  });

  it("finds the squad of a hero", () => {
    expect(squadOfHero(squads, "b2")).toBe(2);
    expect(squadOfHero(squads, "Z")).toBe(0);
  });
});

describe("card component ids", () => {
  it("round-trips kind, argument and player, also with colons in the name", () => {
    expect(readCardId(cardId("page", "Alpha", "gear"))).toEqual({ kind: "page", arg: "gear", player: "Alpha" });
    expect(readCardId(cardId("put", "A:B", "2.3"))).toEqual({ kind: "put", arg: "2.3", player: "A:B" });
    expect(readCardId(cardId("edit", "Alpha"))).toEqual({ kind: "edit", arg: "", player: "Alpha" });
  });

  it("leaves the ids of other components alone", () => {
    expect(readCardId("card")).toBeUndefined();
    expect(readCardId("whois:roster")).toBeUndefined();
    expect(readCardId("kvk:yes:2026-11-28")).toBeUndefined();
  });
});
