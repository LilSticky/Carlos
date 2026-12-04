import type { APIEmbed, APIEmbedField } from "discord.js";
import { z } from "zod";
import { COLORS } from "./card.js";
import { cut, dayMonth, percent, short, table } from "./format.js";

/**
 * /duel and /lead drops: Alliance Duel from the web-app (door "duel", actions "highlights" and "performance").
 * Members see their own figures with next steps and who stands out for the good; who fell on the week before is for
 * R4 and R5 only. The web-app words the same tips on its Alliance Duel pages (web/src/pages/duelTips.ts).
 */

const num = z.number().nullable().catch(null);
const day = z.object({ day: z.string(), level: z.number() }).nullable().catch(null);

const tip = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("missed"), prev: z.number() }),
  z.object({ kind: z.literal("drop"), last: z.number(), prev: z.number() }),
  z.object({ kind: z.literal("trend"), growth: z.number(), best: z.number() }),
  z.object({ kind: z.literal("weakDay"), day: z.string(), level: z.number(), target: z.number() }),
]);
export type Tip = z.infer<typeof tip>;

const highlights = z.object({
  week: z.string().nullable().catch(null),
  targetLevel: z.number(),
  highlights: z
    .array(
      z.object({
        key: z.enum(["level", "risers", "full", "streak"]),
        entries: z.array(z.object({ name: z.string(), value: z.number() })),
      }),
    )
    .catch([]),
  mine: z
    .object({
      name: z.string(),
      weeksData: z.number(),
      avgLevel: num,
      atTarget: num,
      avgAd: num,
      lastAd: num,
      bestAd: num,
      streak: z.number().catch(0),
      bestDay: day,
    })
    .nullable()
    .catch(null),
  // a tip Carlos does not know yet is left out, not the whole card
  tips: z.array(z.unknown()).transform((l) => l.flatMap((t) => { const p = tip.safeParse(t); return p.success ? [p.data] : []; })).catch([]),
});
export type DuelHighlights = z.infer<typeof highlights>;

const drops = z.object({
  week: z.string().nullable(),
  prevWeek: z.string().nullable(),
  drops: z.array(
    z.object({ name: z.string(), rank: z.string().catch(""), last: z.number(), prev: z.number(), change: z.number(), pct: num }),
  ),
});
export type DuelDrops = z.infer<typeof drops>;

export function readDuelHighlights(raw: unknown): DuelHighlights | undefined {
  const p = highlights.safeParse(raw);
  return p.success ? p.data : undefined;
}

export function readDuelDrops(raw: unknown): DuelDrops | undefined {
  const p = drops.safeParse(raw);
  return p.success ? p.data : undefined;
}

/** One tip in plain words: what the figure says and the next step (the same words as the web-app). */
export function tipText(t: Tip): string {
  switch (t.kind) {
    case "missed":
      return `No score last week, after ${short(t.prev)} the week before. Even a few days at the target count again this week.`;
    case "drop":
      return `${short(t.last)} last week, ${short(t.prev)} the week before. Matching ${short(t.prev)} again is within reach.`;
    case "trend":
      return `Your recent weeks run ${Math.abs(Math.round(t.growth * 100))}% under your earlier ones. Your best week was ${short(t.best)}, so the potential is there.`;
    case "weakDay":
      return `${t.day} is your weakest duel day, at reward level ${t.level.toFixed(1)}. Reaching level ${t.target} there lifts your whole week.`;
  }
}

const HIGHLIGHT: Readonly<Record<DuelHighlights["highlights"][number]["key"], { title: string; value: (v: number) => string }>> = {
  level: { title: "Highest reward level", value: (v) => `level ${v.toFixed(1)}` },
  risers: { title: "Top risers", value: (v) => percent(v) },
  full: { title: "All days at level 9 last week", value: () => "all 9s" },
  streak: { title: "Weeks in a row at target", value: (v) => `${v} ${v === 1 ? "week" : "weeks"}` },
};

const level = (v: number | null) => (v === null ? "-" : v.toFixed(1));

/**
 * The /duel card, only to the asker: their own figures and next steps, then who stands out for the good. Nobody else
 * is named for a fall or a miss.
 */
export function duelEmbeds(d: DuelHighlights): APIEmbed[] {
  const out: APIEmbed[] = [];
  const m = d.mine;
  if (m && m.weeksData > 0) {
    const fields: APIEmbedField[] = [
      { name: "Avg reward level", value: `${level(m.avgLevel)} (target ${d.targetLevel})`, inline: true },
      { name: "Days at target", value: percent(m.atTarget, false), inline: true },
      { name: "Weeks in a row at target", value: String(m.streak), inline: true },
      { name: "Avg weekly AD", value: short(m.avgAd), inline: true },
      { name: "Last week", value: short(m.lastAd), inline: true },
      { name: "Best week", value: short(m.bestAd), inline: true },
    ];
    out.push({
      title: `Your Alliance Duel${d.week ? ` (week of ${dayMonth(d.week)})` : ""}`,
      color: COLORS.ours,
      fields,
      description: cut(
        d.tips.length
          ? `**Your next steps**\n${d.tips.map((t) => `- ${tipText(t)}`).join("\n")}`
          : "**Your next steps**\nEvery duel day at the target or above, and no week falling behind. Keep it up.",
        4096,
      ),
    });
  } else {
    out.push({
      title: "Your Alliance Duel",
      color: COLORS.ours,
      description: "No Alliance Duel figures for you yet. They come with the next AD import.",
    });
  }
  if (d.highlights.length) {
    out.push({
      title: "Standing out",
      color: COLORS.ours,
      fields: d.highlights.map((h) => ({
        name: HIGHLIGHT[h.key].title,
        value: cut(h.entries.map((e, i) => `${i + 1}. **${e.name}** ${HIGHLIGHT[h.key].value(e.value)}`).join("\n"), 1024),
        inline: true,
      })),
    });
  }
  return out;
}

/** How many drops the /lead drops table shows; the web-app's Members > Performance has all of them. */
export const DROPS_SHOWN = 20;

/** /lead drops, only to the officer: who scored fewer AD points last week than the week before, biggest fall first. */
export function dropsEmbed(d: DuelDrops): APIEmbed {
  if (!d.week || !d.prevWeek) {
    return { title: "Alliance Duel drops", color: COLORS.officer, description: "Not two AD weeks imported yet." };
  }
  const title = `Alliance Duel drops: week of ${dayMonth(d.week)} against ${dayMonth(d.prevWeek)}`;
  if (!d.drops.length) {
    return { title, color: COLORS.officer, description: "Nobody scored less than the week before." };
  }
  const shown = d.drops.slice(0, DROPS_SHOWN);
  const rows = shown.map((x) => [cut(x.name, 14), short(x.prev), short(x.last), short(x.change), x.pct === null ? "-" : percent(x.pct)]);
  const more = d.drops.length > shown.length ? `\n${d.drops.length - shown.length} more on the website, Members > Performance.` : "";
  return {
    title,
    color: COLORS.officer,
    description: cut(
      `${d.drops.length} ${d.drops.length === 1 ? "member" : "members"} below the week before. Members never see this list.\n` +
        table(["Player", "Before", "Last", "Change", "%"], rows, ["l", "r", "r", "r", "r"]) +
        more,
      4096,
    ),
  };
}
