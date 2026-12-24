import { describe, expect, it } from "vitest";
import { helpEmbed, helpUrl, isOldSiegeButton, isOpen, readHelp, type SiegeHelp } from "./siege.js";

const raw = {
  run: "2026-11-26 20:00",
  start: "2026-11-26T22:00:00.000Z",
  opens: "2026-11-26T21:45:00.000Z",
  closes: "2026-11-26T22:45:00.000Z",
  members: 7,
};
const help = readHelp(raw) as SiegeHelp;
const at = (time: string) => new Date(`2026-11-26T${time}:00Z`);

describe("the web-app's answer", () => {
  it("is the next siege, none, or unreadable", () => {
    expect(help).toMatchObject({ run: raw.run, start: at("22:00"), members: 7 });
    expect(readHelp({ run: null })).toBeNull();
    expect(readHelp({ ...raw, start: "soon" })).toBeUndefined();
    expect(readHelp({ error: "no" })).toBeUndefined();
  });

  it("is due while the list is open", () => {
    expect(isOpen(help, at("21:44"))).toBe(false);
    expect(isOpen(help, at("21:45"))).toBe(true);
    expect(isOpen(help, at("22:45"))).toBe(false);
  });
});

describe("the post", () => {
  it("says how many members need a squad and names nobody", () => {
    expect(helpEmbed(help).description).toContain("**7 members need a squad.**");
    expect(helpEmbed({ ...help, members: 1 }).description).toContain("**1 member needs a squad.**");
    expect(helpEmbed({ ...help, members: null }).description).toContain("The list shows who needs a squad.");
    expect(helpEmbed(help).description).toContain("<t:1795730400:R>");
  });

  it("links the list", () => {
    expect(helpUrl("https://site.example")).toBe("https://site.example/#/siege");
  });
});

it("knows the buttons of the old posts", () => {
  for (const id of ["siege:x", "siege-out:x", "siege-part:x", "siege-result:x", "siege-form:x"]) expect(isOldSiegeButton(id)).toBe(true);
  expect(isOldSiegeButton("kvk:x")).toBe(false);
});
