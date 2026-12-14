import { describe, expect, it } from "vitest";
import { cardEmbed, countsKey, dueNow, parseButton, readCard, readWish, teamWhen, wishReply, type SignupCard } from "./elixir.js";

const card: SignupCard = {
  week: "2026-12-14",
  open: true,
  closesAt: new Date("2026-12-16T20:00:00Z"),
  closes: "Day III 18:00",
  teams: {
    A: { dayName: "Day V", time: "14:00", start: new Date("2026-12-18T16:00:00Z") },
    B: { dayName: "Day V", time: "", start: new Date("2026-12-18T02:00:00Z") },
  },
  counts: { A: 3, B: 1 },
};
const raw = {
  ...card,
  closesAt: card.closesAt.toISOString(),
  teams: { A: { ...card.teams.A, start: card.teams.A.start.toISOString() }, B: { ...card.teams.B, start: card.teams.B.start.toISOString() } },
};
const none = { messageId: null, closed: false, shown: null };

describe("the web-app's answers", () => {
  it("reads the card and a wish, and refuses garbage", () => {
    expect(readCard(raw)).toEqual(card);
    expect(readCard({ week: "2026-12-14" })).toBeUndefined();
    expect(readWish({ ...raw, member: "Ann", wish: "B" })).toEqual({ ...card, member: "Ann", wish: "B" });
    expect(readWish({ ...raw, member: "Ann", wish: "" })?.wish).toBe("");
    expect(readWish({ ...raw, member: "Ann", wish: "C" })).toBeUndefined();
  });
});

describe("dueNow", () => {
  it("posts once while open, follows the counts, closes once", () => {
    expect(dueNow(card, none)).toBe("invite");
    expect(dueNow({ ...card, open: false }, none)).toBeNull();
    expect(dueNow(card, { messageId: "1", closed: false, shown: "3/1" })).toBeNull();
    expect(dueNow(card, { messageId: "1", closed: false, shown: "2/1" })).toBe("counts");
    expect(dueNow({ ...card, open: false }, { messageId: "1", closed: false, shown: "3/1" })).toBe("close");
    expect(dueNow({ ...card, open: false }, { messageId: "1", closed: true, shown: "3/1" })).toBeNull();
    expect(countsKey(card)).toBe("3/1");
  });
});

describe("the buttons", () => {
  it("carry the team and the week", () => {
    expect(parseButton("elixir-a:2026-12-14")).toEqual({ team: "A", week: "2026-12-14" });
    expect(parseButton("elixir-b:2026-12-14")).toEqual({ team: "B", week: "2026-12-14" });
    expect(parseButton("elixir-out:2026-12-14")).toEqual({ team: "", week: "2026-12-14" });
    expect(parseButton("siege:x")).toBeUndefined();
  });
});

describe("the texts", () => {
  it("show each team's time in the reader's own time, or that it is not set", () => {
    expect(teamWhen(card, "A")).toBe("Day V at <t:1797609600:t>");
    expect(teamWhen(card, "B")).toBe("Day V, time not set yet");
  });

  it("show the counts but never a name", () => {
    const open = cardEmbed(card);
    expect(open.description).toContain("**Team A**: Day V at <t:1797609600:t>");
    expect(open.description).toContain("<t:1797451200:F>");
    expect(open.fields[0]?.value).toBe("Team A: **3** · Team B: **1**");
    expect(cardEmbed(card, true).description).toContain("closed");
  });

  it("answer a press privately", () => {
    expect(wishReply({ ...card, member: "Ann", wish: "A" })).toContain("You asked for **Team A**, Ann: Day V at <t:1797609600:t>.");
    expect(wishReply({ ...card, member: "Ann", wish: "" })).toContain("Your wish is withdrawn, Ann.");
  });
});
