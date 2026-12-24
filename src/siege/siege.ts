import { z } from "zod";

/**
 * Undead Siege: the web-app shows who still needs a squad while a siege runs, and whoever sends one taps Sent there.
 * Carlos posts the link once the list opens, shortly before the start. Nobody signs up here.
 */
export interface SiegeHelp {
  /** The web-app's key of the siege: its start in server time ("2026-11-26 20:00"). */
  readonly run: string;
  readonly start: Date;
  /** When the list opens and closes. */
  readonly opens: Date;
  readonly closes: Date;
  /** How many members still need a squad; null while the list is closed or nobody knows the stage. */
  readonly members: number | null;
}

const iso = z.string().transform((s, ctx) => {
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) ctx.addIssue({ code: "custom", message: "not a time" });
  return d;
});
const helpAnswer = z.union([
  z.object({ run: z.null() }),
  z.object({ run: z.string().min(1), start: iso, opens: iso, closes: iso, members: z.number().nullable() }),
]);

/** The web-app's `help` answer: the siege that runs or comes next, null when none is planned, undefined when unreadable. */
export function readHelp(raw: unknown): SiegeHelp | null | undefined {
  const p = helpAnswer.safeParse(raw);
  if (!p.success) return undefined;
  return p.data.run === null ? null : (p.data as SiegeHelp);
}

/** The link is due while the list is open. */
export const isOpen = (h: SiegeHelp, now: Date): boolean => now >= h.opens && now < h.closes;

/** Discord's own time markup: each reader sees their local time. */
export const stamp = (d: Date, style: "t" | "R" | "F" = "t"): string => `<t:${Math.floor(d.getTime() / 1000)}:${style}>`;

/** The help list on the web-app. */
export const helpUrl = (origin: string): string => `${origin}/#/siege`;

/** The post with the link; the button below it opens the list. */
export function helpEmbed(h: SiegeHelp) {
  const need =
    h.members === null ? "The list shows who needs a squad." : `**${h.members === 1 ? "1 member needs" : `${h.members} members need`} a squad.**`;
  return {
    title: "Undead Siege",
    color: 0x356854,
    description: [
      `Starts at ${stamp(h.start)} (${stamp(h.start, "R")}).`,
      `${need} Open the list, send a squad to someone near you and tap **Sent**, so everyone sees who is still open.`,
      "Keep your strongest squad home, and do not relocate until the siege is over.",
    ].join("\n\n"),
  };
}

/** Buttons and forms of the posts from before the help list (sign-up, defense plan, results). */
export const isOldSiegeButton = (customId: string): boolean => /^siege(-out|-part|-result|-form)?:/.test(customId);
