import { z } from "zod";
import { stamp } from "../siege/siege.js";

/**
 * Elixir Scramble sign-up: the web-app (door `elixir`, actions `next` and `wish`) knows the week, whether the website
 * sign-up is open, each team's match time and how many asked for each team. Carlos posts one invitation a week in the
 * announcement channel with Team A, Team B and Withdraw, passes each press on as the linked member's wish, and closes
 * the card when the sign-up closes. Only counts are shown: a member never sees another member's wish.
 */
export type Team = "A" | "B";

export interface SignupCard {
  /** Day I of the week ("YYYY-MM-DD"): one card a week. */
  readonly week: string;
  readonly open: boolean;
  readonly closesAt: Date;
  /** "Day III 18:00" (server time). */
  readonly closes: string;
  readonly teams: Readonly<Record<Team, { readonly dayName: string; readonly time: string; readonly start: Date }>>;
  readonly counts: Readonly<Record<Team, number>>;
}

const iso = z.string().transform((s, ctx) => {
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) ctx.addIssue({ code: "custom", message: "not a time" });
  return d;
});
const teamInfo = z.object({ dayName: z.string(), time: z.string(), start: iso });
const card = z.object({
  week: z.string().min(1),
  open: z.boolean(),
  closesAt: iso,
  closes: z.string(),
  teams: z.object({ A: teamInfo, B: teamInfo }),
  counts: z.object({ A: z.number(), B: z.number() }),
});

/** The web-app's `next` answer, or undefined when unreadable. */
export function readCard(raw: unknown): SignupCard | undefined {
  const p = card.safeParse(raw);
  return p.success ? p.data : undefined;
}

const wishAnswer = card.extend({ member: z.string(), wish: z.enum(["A", "B", ""]) });
export type WishAnswer = SignupCard & { readonly member: string; readonly wish: Team | "" };
/** The web-app's `wish` answer, or undefined when unreadable. */
export function readWish(raw: unknown): WishAnswer | undefined {
  const p = wishAnswer.safeParse(raw);
  return p.success ? p.data : undefined;
}

/** What Carlos has posted for a week (kept in its database, so a restart neither posts twice nor forgets the card). */
export interface ElixirPosts {
  readonly messageId: string | null;
  readonly closed: boolean;
  /** The counts the card shows now ("3/1"), so it is edited only when they change. */
  readonly shown: string | null;
}

/** "invite" while the sign-up is open and the week has no card; "close" once it closed; "counts" when they changed. */
export function dueNow(c: SignupCard, posts: ElixirPosts): "invite" | "close" | "counts" | null {
  if (!posts.messageId) return c.open ? "invite" : null;
  if (posts.closed) return null;
  if (!c.open) return "close";
  return posts.shown === countsKey(c) ? null : "counts";
}

export const countsKey = (c: Pick<SignupCard, "counts">): string => `${c.counts.A}/${c.counts.B}`;

/** The button ids: the week follows, so a press on last week's card is refused instead of counted for this week. */
export const ELIXIR_TEAM_A = "elixir-a:";
export const ELIXIR_TEAM_B = "elixir-b:";
export const ELIXIR_WITHDRAW = "elixir-out:";

/** The team (or "" for Withdraw) and week of a button id; undefined when it is no Elixir button. */
export function parseButton(id: string): { team: Team | ""; week: string } | undefined {
  for (const [prefix, team] of [[ELIXIR_TEAM_A, "A"], [ELIXIR_TEAM_B, "B"], [ELIXIR_WITHDRAW, ""]] as const) {
    if (id.startsWith(prefix)) return { team, week: id.slice(prefix.length) };
  }
  return undefined;
}

const PURPLE = 0x6b4f8c;

/** "Day V at <t:…:t>" (each reader's own time), or "Day V, time not set yet". */
export function teamWhen(c: SignupCard, team: Team): string {
  const t = c.teams[team];
  return t.time ? `${t.dayName} at ${stamp(t.start)}` : `${t.dayName}, time not set yet`;
}

/** The invitation embed; `closed` once the sign-up closed. */
export function cardEmbed(c: SignupCard, closed = false) {
  const fields = [{ name: "Asked so far", value: `Team A: **${c.counts.A}** · Team B: **${c.counts.B}**` }];
  return {
    title: "Elixir Scramble sign-up",
    color: PURPLE,
    description: closed
      ? "The sign-up is closed. The officers set the teams now; you see yours on the website once they publish them."
      : [
          "A 30-minute battle against another alliance. Pick the team whose time suits you:",
          "",
          `- **Team A**: ${teamWhen(c, "A")}`,
          `- **Team B**: ${teamWhen(c, "B")}`,
          "",
          "Then sign up in the game too. You can switch or withdraw until the sign-up closes " +
            `${stamp(c.closesAt, "F")} (${stamp(c.closesAt, "R")}).`,
        ].join("\n"),
    fields,
  };
}

/** The private answer to a press. */
export function wishReply(a: WishAnswer): string {
  if (!a.wish) return `Your wish is withdrawn, ${a.member}. Pick a team again any time until the sign-up closes ${stamp(a.closesAt, "F")}.`;
  return (
    `You asked for **Team ${a.wish}**, ${a.member}: ${teamWhen(a, a.wish)}. Sign up in the game too, if you have not yet. ` +
    `You can switch or withdraw until the sign-up closes ${stamp(a.closesAt, "F")}.`
  );
}
