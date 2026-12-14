import { z } from "zod";
import { stamp } from "../siege/siege.js";
const iso = z.string().transform((s, ctx) => {
    const d = new Date(s);
    if (Number.isNaN(d.getTime()))
        ctx.addIssue({ code: "custom", message: "not a time" });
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
export function readCard(raw) {
    const p = card.safeParse(raw);
    return p.success ? p.data : undefined;
}
const wishAnswer = card.extend({ member: z.string(), wish: z.enum(["A", "B", ""]) });
/** The web-app's `wish` answer, or undefined when unreadable. */
export function readWish(raw) {
    const p = wishAnswer.safeParse(raw);
    return p.success ? p.data : undefined;
}
/** "invite" while the sign-up is open and the week has no card; "close" once it closed; "counts" when they changed. */
export function dueNow(c, posts) {
    if (!posts.messageId)
        return c.open ? "invite" : null;
    if (posts.closed)
        return null;
    if (!c.open)
        return "close";
    return posts.shown === countsKey(c) ? null : "counts";
}
export const countsKey = (c) => `${c.counts.A}/${c.counts.B}`;
/** The button ids: the week follows, so a press on last week's card is refused instead of counted for this week. */
export const ELIXIR_TEAM_A = "elixir-a:";
export const ELIXIR_TEAM_B = "elixir-b:";
export const ELIXIR_WITHDRAW = "elixir-out:";
/** The team (or "" for Withdraw) and week of a button id; undefined when it is no Elixir button. */
export function parseButton(id) {
    for (const [prefix, team] of [[ELIXIR_TEAM_A, "A"], [ELIXIR_TEAM_B, "B"], [ELIXIR_WITHDRAW, ""]]) {
        if (id.startsWith(prefix))
            return { team, week: id.slice(prefix.length) };
    }
    return undefined;
}
const PURPLE = 0x6b4f8c;
/** "Day V at <t:…:t>" (each reader's own time), or "Day V, time not set yet". */
export function teamWhen(c, team) {
    const t = c.teams[team];
    return t.time ? `${t.dayName} at ${stamp(t.start)}` : `${t.dayName}, time not set yet`;
}
/** The invitation embed; `closed` once the sign-up closed. */
export function cardEmbed(c, closed = false) {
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
export function wishReply(a) {
    if (!a.wish)
        return `Your wish is withdrawn, ${a.member}. Pick a team again any time until the sign-up closes ${stamp(a.closesAt, "F")}.`;
    return (`You asked for **Team ${a.wish}**, ${a.member}: ${teamWhen(a, a.wish)}. Sign up in the game too, if you have not yet. ` +
        `You can switch or withdraw until the sign-up closes ${stamp(a.closesAt, "F")}.`);
}
//# sourceMappingURL=elixir.js.map