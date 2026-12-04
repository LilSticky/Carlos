import { describe, expect, it } from "vitest";
import { findMember, findTypedMember, guessMembers, MemberList, suggestMembers } from "./members.js";

const names = ["Ánna Bell", "Bob", "Kibo", "Zed"];

describe("findMember", () => {
  it("matches ignoring case, accents and spaces", () => {
    expect(findMember(names, "annabell")).toBe("Ánna Bell");
    expect(findMember(names, " BOB ")).toBe("Bob");
  });

  it("does not guess from part of a name", () => {
    expect(findMember(names, "bo")).toBeUndefined();
    expect(findMember(names, "  ")).toBeUndefined();
  });
});

describe("suggestMembers", () => {
  it("puts names that start with the text before names that contain it", () => {
    expect(suggestMembers(names, "bo")).toEqual(["Bob", "Kibo"]);
  });

  it("offers the first names when nothing is typed, up to the limit", () => {
    expect(suggestMembers(names, "", 2)).toEqual(["Ánna Bell", "Bob"]);
  });
});

describe("MemberList", () => {
  it("asks the sheet again only when the list is old", async () => {
    let calls = 0, now = 0;
    const list = new MemberList({ members: async () => { calls++; return ["A"]; } }, () => now, 1000);
    expect(list.peek()).toEqual([]);
    await list.names();
    now = 999;
    await list.names();
    expect(calls).toBe(1);
    now = 1000;
    await list.names();
    expect(calls).toBe(2);
    await list.fresh();
    expect(calls).toBe(3);
    expect(list.peek()).toEqual(["A"]);
  });
});

describe("findTypedMember", () => {
  const list = ["Muffinman", "Muffinmania", "Bob", "Gravelord"];

  it("takes a name with its last letters left off when only one member fits", () => {
    expect(findTypedMember(list, "gravelo")).toBe("Gravelord");
    expect(findTypedMember(list, "Muffinmani")).toBe("Muffinmania");
  });

  it("prefers the exact name, and refuses two fits, short texts and more than 3 missing letters", () => {
    expect(findTypedMember(list, "muffinman")).toBe("Muffinman");
    expect(findTypedMember(list, "Muffinma")).toBeUndefined();
    expect(findTypedMember(list, "Bo")).toBeUndefined();
    expect(findTypedMember(list, "Grave")).toBeUndefined();
  });
});

describe("guessMembers", () => {
  const list = ["Muffinman", "Muffin", "Sam Rock", "Bo", "Kibo"];

  it("puts the member whose name equals a Discord name first, then names that hold it or are held", () => {
    expect(guessMembers(list, ["muffin_man", "Muffi"])).toEqual(["Muffinman", "Muffin"]);
    expect(guessMembers(list, ["SamRock.LAP"])).toEqual(["Sam Rock"]);
  });

  it("looks at nickname, display name and username alike and skips empty ones", () => {
    expect(guessMembers(list, [null, undefined, "xx", "kibo"])).toEqual(["Kibo"]);
  });

  it("guesses nothing from short or unrelated names", () => {
    expect(guessMembers(list, ["bo", "zz"])).toEqual([]);
    expect(guessMembers(list, ["Charlie"])).toEqual([]);
  });

  it("offers at most `limit` names", () => {
    expect(guessMembers(list, ["muffinman"], 1)).toEqual(["Muffinman"]);
  });
});
