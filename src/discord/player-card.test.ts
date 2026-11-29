import { describe, expect, it } from "vitest";
import { readCard } from "../cards/card.js";
import { cardMessage, editorMessage } from "./player-card.js";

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
  it("shows both menus at once, Swap greyed out until both are picked, and Cancel", () => {
    const c = parts(editorMessage(card, {}));
    expect(c.map((x) => x.label ?? x.custom_id)).toEqual(["Squad 2 ↑", "pcpick::Alpha", "pcput::Alpha", "Swap", "Cancel"]);
    expect(c.find((x) => x.custom_id === "pcput::Alpha")?.disabled).toBe(true);
    expect(c.find((x) => x.label === "Swap")?.disabled).toBe(true);
  });

  it("keeps the hero taken out and offers the others to put in, those in no squad first", () => {
    const m = editorMessage(card, { slot: "1.1" });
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

  it("lets Swap save once both are picked", () => {
    const m = editorMessage(card, { slot: "1.1", hero: "B1" });
    const swap = parts(m).find((x) => x.label === "Swap");
    expect(swap).toMatchObject({ custom_id: "pcswap:1.1|B1:Alpha", disabled: false });
    expect(m.content).toContain("**A2** out, **B1** in (Squad 1): A2 goes to Squad 2");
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
