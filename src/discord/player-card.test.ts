import { describe, expect, it } from "vitest";
import { readCard } from "../cards/card.js";
import { MessageFlags } from "discord.js";
import { cardMessage, editorMessage, fetchCard, pageAsker } from "./player-card.js";

const card = readCard({
  matches: [],
  player: {
    name: "Alpha",
    member: true,
    intel: {
      roster: [
        { group: "Usual squads", setup: "Squad 1", heroes: "A1 140, A2 140" },
        { group: "Usual squads", setup: "Squad 2", heroes: "B1 120" },
      ],
      heroes: [{ hero: "A1" }, { hero: "A2" }, { hero: "B1" }, { hero: "X1", level: 90 }],
    },
  },
})!;

/** The components of an editor message as plain JSON. */
const parts = (m: ReturnType<typeof editorMessage>) =>
  m.components.flatMap((r) => r.toJSON().components as unknown[]) as { type: number; custom_id: string; disabled?: boolean; label?: string; options?: { value: string; default?: boolean; description?: string }[] }[];

describe("squad editor", () => {
  it("shows one squad: a button per squad, its number menu, its heroes, Save greyed out, and Cancel", () => {
    const m = editorMessage(card, {});
    const c = parts(m);
    expect(c.map((x) => x.label ?? x.custom_id)).toEqual(["Squad 1", "Squad 2", "pcsqto:1:Alpha", "pcpick::Alpha", "pcput::Alpha", "Save", "Cancel"]);
    expect(c.find((x) => x.custom_id === "pcpick::Alpha")?.options?.map((o) => o.value)).toEqual(["1.0", "1.1"]);
    expect(c.find((x) => x.custom_id === "pcput::Alpha")?.disabled).toBe(true);
    expect(c.find((x) => x.label === "Save")?.disabled).toBe(true);
    expect(m.embeds[0]?.title).toBe("Alpha · Squad 1");
    expect(m.embeds[0]?.fields?.map((f) => f.name)).toEqual([expect.stringMatching(/^Squad 1/)]);
  });

  it("switches to another squad with its button", () => {
    const m = editorMessage(card, { shown: 2 });
    const c = parts(m);
    expect(c.find((x) => x.custom_id === "pcpick::Alpha")?.options?.map((o) => o.value)).toEqual(["2.0"]);
    expect(c.find((x) => x.custom_id === "pcsqto:2:Alpha")).toBeDefined();
    expect(m.embeds[0]?.fields?.map((f) => f.name)).toEqual([expect.stringMatching(/^Squad 2/)]);
  });

  it("keeps the hero taken out and offers the others to put in, those in no squad first", () => {
    const m = editorMessage(card, { shown: 1, slot: "1.1" });
    const c = parts(m);
    expect(c.find((x) => x.custom_id === "pcpick::Alpha")?.options?.find((o) => o.default)?.value).toBe("1.1");
    const put = c.find((x) => x.custom_id === "pcput:1.1:Alpha");
    expect(put?.disabled).toBe(false);
    expect(put?.options?.map((o) => [o.value, o.description])).toEqual([
      ["X1", "In no squad · Lv 90"],
      ["A1", "In Squad 1: swaps places with A2"],
      ["B1", "In Squad 2: swaps places with A2"],
    ]);
    expect(m.content).toContain("**A2** out of Squad 1");
  });

  it("lets Save store the hero swap once both are picked", () => {
    const m = editorMessage(card, { shown: 1, slot: "1.1", hero: "B1" });
    expect(parts(m).find((x) => x.label === "Save")).toMatchObject({ custom_id: "pcswap:1.1|B1:Alpha", disabled: false });
    expect(m.content).toContain("**A2** out, **B1** in: A2 goes to Squad 2");
  });
});

describe("squad number", () => {
  const unknown = readCard({
    matches: [],
    player: {
      name: "Alpha",
      member: true,
      intel: {
        roster: [
          { group: "Usual squads", setup: "Squad 1", heroes: "A1 140, A2 140" },
          { group: "Usual squads", setup: "Squad ?", heroes: "B1 120" },
        ],
      },
    },
  })!;

  it("names a squad without a known number Squad ? and offers every number, saying which squad it swaps with", () => {
    const m = editorMessage(unknown, { shown: 2 });
    const c = parts(m);
    expect(c.slice(0, 2).map((x) => x.label)).toEqual(["Squad 1", "Squad ? (B1)"]);
    expect(c.find((x) => x.custom_id === "pcsqto:2:Alpha")?.options?.map((o) => [o.value, o.description])).toEqual([
      ["1", "Swaps with Squad 1: A1, A2"],
      ["2", "No squad there yet"],
      ["3", "No squad there yet"],
      ["4", "No squad there yet"],
    ]);
    expect(m.content).toContain("**Squad ?** means nobody has shown its number yet");
  });

  it("lets Save store the new number once it is picked", () => {
    const m = editorMessage(unknown, { shown: 2, to: "1" });
    expect(parts(m).find((x) => x.label === "Save")).toMatchObject({ custom_id: "pcorder:2|1:Alpha", disabled: false });
    expect(m.content).toContain("**Squad ? (B1)** becomes **Squad 1**; Squad 1 takes its place (Squad ?)");
  });
});

describe("gear view menu", () => {
  const withGear = readCard({
    matches: [],
    player: {
      name: "Alpha",
      member: true,
      intel: {
        roster: [{ group: "Usual squads", setup: "Squad 1", heroes: "A1 140" }],
        gear: [{ hero: "A1", role: "Carry", slot: "Sword", rarity: "UR", level: 40, now: "PvP, PvE" }],
      },
    },
  })!;

  it("offers Worn now, PvP and PvE under the Gear page, the page shown picked", () => {
    const m = cardMessage(withGear, "gearPve", false);
    const menu = m.components.flatMap((r) => r.toJSON().components as unknown[]).find((c) => (c as { custom_id: string }).custom_id === "pcview::Alpha") as
      | { options: { value: string; default?: boolean }[] }
      | undefined;
    expect(menu?.options.map((o) => [o.value, o.default])).toEqual([["gear", false], ["gearPvp", false], ["gearPve", true]]);
    expect(m.embeds[0]?.title).toBe("Alpha · Gear for PvE");
    // the Gear button leads back to the overview while any gear view is shown
    const gearButton = m.components[0]!.toJSON().components.find((c) => (c as { custom_id?: string }).custom_id === "pc:overview:Alpha");
    expect(gearButton).toBeDefined();
  });

  it("has no menu on the other pages", () => {
    const ids = cardMessage(withGear, "squads", false).components.flatMap((r) => r.toJSON().components as { custom_id?: string }[]).map((c) => c.custom_id);
    expect(ids).not.toContain("pcview::Alpha");
  });
});

describe("fetchCard", () => {
  it("sends the asker with a private card and keeps cards for different askers apart", async () => {
    const calls: unknown[] = [];
    const d = {
      callSheet: async (_key: string, _action: string, args: Record<string, unknown>) => {
        calls.push(args);
        return { matches: [], player: { name: "Zulu", member: true } };
      },
      log: () => undefined,
    };
    await fetchCard("Zulu", d as never, true, "100000000000000001");
    await fetchCard("Zulu", d as never, false);
    await fetchCard("Zulu", d as never, false, "100000000000000001");
    expect(calls).toEqual([{ query: "Zulu", asker: "100000000000000001" }, { query: "Zulu" }]);
  });
});

describe("pageAsker", () => {
  const press = (ephemeral: boolean) => ({ user: { id: "100000000000000001" }, message: { flags: { has: (f: MessageFlags) => ephemeral && f === MessageFlags.Ephemeral } } });
  it("fetches a page for the presser when it stays private", () => {
    expect(pageAsker(press(true), true)).toBe("100000000000000001");
    expect(pageAsker(press(false), false)).toBe("100000000000000001");
    expect(pageAsker(press(true), false)).toBe("100000000000000001");
  });
  it("leaves the asker out when the asker turns the page of an old public card", () => {
    expect(pageAsker(press(false), true)).toBeUndefined();
  });
});

describe("menu of other matches", () => {
  it("offers a name seen in two Kingdoms once, since Discord refuses equal values", () => {
    const card = readCard({
      matches: [
        { name: "Alpha", kingdom: "330", member: true },
        { name: "Alphabet", kingdom: "330", alliance: "ABC" },
        { name: "Alphabet", kingdom: "401", alliance: "XYZ" },
        { name: "Alphanumeric", kingdom: "401" },
      ],
      player: { name: "Alpha", member: true },
    })!;
    const menu = cardMessage(card, "overview", true)
      .components.flatMap((r) => r.toJSON().components as { custom_id?: string; options?: { value: string }[] }[])
      .find((c) => c.custom_id === "card");
    expect(menu?.options?.map((o) => o.value)).toEqual(["Alphabet", "Alphanumeric"]);
  });
});
