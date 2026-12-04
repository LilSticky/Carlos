import { describe, expect, it } from "vitest";
import { dropsEmbed, duelEmbeds, readDuelDrops, readDuelHighlights, tipText } from "./duel.js";

const M = 1_000_000;
const highlights = {
  week: "2026-11-23",
  targetLevel: 5,
  highlights: [
    { key: "level", entries: [{ name: "Alpha", value: 8.79 }, { name: "Bravo", value: 3.72 }] },
    { key: "streak", entries: [{ name: "Alpha", value: 5 }] },
  ],
  mine: {
    name: "Bravo", rank: "R2", weeksData: 3, flags: ["rising"], avgLevel: 3.72, lvl9: 0, atTarget: 0.61, zero: 7,
    avgAd: 9.3 * M, lastAd: 18 * M, prevAd: 10 * M, bestAd: 18 * M, growth: 1, streak: 1,
    bestDay: { day: "Day I", level: 4 }, worstDay: { day: "Day IV", level: 2.33 },
  },
  tips: [{ kind: "weakDay", day: "Day IV", level: 7 / 3, target: 5 }, { kind: "something new" }],
};

describe("/duel", () => {
  const embeds = duelEmbeds(readDuelHighlights(highlights)!);

  it("shows the member's own figures and next steps, leaving out a tip Carlos does not know", () => {
    expect(embeds[0]?.title).toBe("Your Alliance Duel (week of 23.11.)");
    expect(embeds[0]?.fields?.[0]).toMatchObject({ name: "Avg reward level", value: "3.7 (target 5)" });
    expect(embeds[0]?.description).toBe(
      "**Your next steps**\n- Day IV is your weakest duel day, at reward level 2.3. Reaching level 5 there lifts your whole week.",
    );
  });

  it("names only who stands out for the good; nothing about zero days or drops", () => {
    expect(embeds[1]?.title).toBe("Standing out");
    expect(embeds[1]?.fields?.map((f) => f.name)).toEqual(["Highest reward level", "Weeks in a row at target"]);
    expect(embeds[1]?.fields?.[1]?.value).toBe("1. **Alpha** 5 weeks");
    expect(JSON.stringify(embeds)).not.toMatch(/zero|drop/i);
  });

  it("says when the member has no figures yet, and praises when there is no tip", () => {
    expect(duelEmbeds(readDuelHighlights({ ...highlights, mine: null, tips: [] })!)[0]?.description).toMatch(/No Alliance Duel figures for you yet/);
    expect(duelEmbeds(readDuelHighlights({ ...highlights, tips: [] })!)[0]?.description).toMatch(/Keep it up\.$/);
  });

  it("words the tips as the web-app does", () => {
    expect(tipText({ kind: "drop", last: 30 * M, prev: 48 * M })).toBe("30M last week, 48M the week before. Matching 48M again is within reach.");
    expect(tipText({ kind: "missed", prev: 48 * M })).toMatch(/^No score last week, after 48M the week before\./);
    expect(tipText({ kind: "trend", growth: -0.41, best: 48 * M })).toBe(
      "Your recent weeks run 41% under your earlier ones. Your best week was 48M, so the potential is there.",
    );
  });
});

describe("/lead drops", () => {
  it("lists the drops in a table, biggest fall first, as the web-app sent them", () => {
    const e = dropsEmbed(
      readDuelDrops({
        week: "2026-11-23",
        prevWeek: "2026-11-16",
        drops: [
          { name: "Alpha", rank: "R4", last: 30 * M, prev: 48 * M, change: -18 * M, pct: -0.375 },
          { name: "Bravo", rank: "R2", last: 9 * M, prev: 10 * M, change: -1 * M, pct: -0.1 },
        ],
      })!,
    );
    expect(e.title).toBe("Alliance Duel drops: week of 23.11. against 16.11.");
    expect(e.description).toContain("2 members below the week before. Members never see this list.");
    expect(e.description).toContain(
      ["Player Before Last Change    %", "Alpha     48M  30M   -18M -37%", "Bravo     10M   9M    -1M -10%"].join("\n"),
    );
  });

  it("says when nobody dropped or there are not two weeks yet", () => {
    expect(dropsEmbed(readDuelDrops({ week: "2026-11-23", prevWeek: "2026-11-16", drops: [] })!).description).toBe(
      "Nobody scored less than the week before.",
    );
    expect(dropsEmbed(readDuelDrops({ week: "2026-11-23", prevWeek: null, drops: [] })!).description).toBe("Not two AD weeks imported yet.");
  });
});
