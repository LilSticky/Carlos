import { describe, expect, it } from "vitest";
import { findRoles, roleChange, roleForRank } from "./roles.js";

const ids = { r4: "4", member: "3", guest: "1", r5: "5" };

describe("roleForRank", () => {
  it("maps the ranks, leaves R5 to a person and changes nothing for an unknown rank", () => {
    expect(["R5", "R4", "R3", "R2", "R1", "", undefined].map(roleForRank)).toEqual(["manual", "r4", "member", "member", "member", undefined, undefined]);
  });
});

describe("roleChange", () => {
  it("moves between R4, Member and Guest both ways and leaves other roles alone", () => {
    expect(roleChange(new Set(["3", "99"]), "r4", ids)).toEqual({ add: ["4"], remove: [] });
    expect(roleChange(new Set(["1"]), "r4", ids)).toEqual({ add: ["3", "4"], remove: ["1"] });
    expect(roleChange(new Set(["4"]), "r4", ids)).toEqual({ add: ["3"], remove: [] });
    expect(roleChange(new Set(["3", "4"]), "r4", ids)).toBeUndefined();
    expect(roleChange(new Set(["3", "4"]), "member", ids)).toEqual({ add: [], remove: ["4"] });
    expect(roleChange(new Set(["4", "3"]), "guest", ids)).toEqual({ add: ["1"], remove: ["4", "3"] });
    expect(roleChange(new Set(["1"]), "member", ids)).toEqual({ add: ["3"], remove: ["1"] });
    expect(roleChange(new Set(["3", "99"]), "member", ids)).toBeUndefined();
  });

  it("never touches someone with the R5 role", () => {
    expect(roleChange(new Set(["5"]), "r4", ids)).toBeUndefined();
    expect(roleChange(new Set(["5", "4"]), "guest", ids)).toBeUndefined();
  });
});

describe("findRoles", () => {
  const roles = [
    { id: "5", name: "R5" },
    { id: "4", name: "r4" },
    { id: "3", name: "Members" },
    { id: "1", name: "Guest" },
  ];
  it("finds the roles by name, or by the ID from the settings", () => {
    expect(findRoles(roles, {})).toEqual({ ids });
    expect(findRoles([...roles, { id: "7", name: "Friends" }], { guest: "7" })).toEqual({ ids: { ...ids, guest: "7" } });
    expect(findRoles(roles.slice(1), {})).toEqual({ ids: { r4: "4", member: "3", guest: "1" } });
  });

  it("does not guess when a role is missing or exists twice", () => {
    expect(findRoles(roles.slice(0, 3), {})).toEqual({ missing: ["Guest"] });
    expect(findRoles([...roles, { id: "8", name: "Member" }], {})).toEqual({ missing: ["Member"] });
    expect(findRoles([...roles, { id: "8", name: "R5" }], {})).toEqual({ missing: ["R5"] });
    expect(findRoles(roles, { r5: "123" })).toEqual({ missing: ["R5"] });
  });
});
