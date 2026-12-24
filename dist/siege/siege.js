import { z } from "zod";
const iso = z.string().transform((s, ctx) => {
    const d = new Date(s);
    if (Number.isNaN(d.getTime()))
        ctx.addIssue({ code: "custom", message: "not a time" });
    return d;
});
const helpAnswer = z.union([
    z.object({ run: z.null() }),
    z.object({ run: z.string().min(1), start: iso, opens: iso, closes: iso, members: z.number().nullable() }),
]);
/** The web-app's `help` answer: the siege that runs or comes next, null when none is planned, undefined when unreadable. */
export function readHelp(raw) {
    const p = helpAnswer.safeParse(raw);
    if (!p.success)
        return undefined;
    return p.data.run === null ? null : p.data;
}
/** The link is due while the list is open. */
export const isOpen = (h, now) => now >= h.opens && now < h.closes;
/** Discord's own time markup: each reader sees their local time. */
export const stamp = (d, style = "t") => `<t:${Math.floor(d.getTime() / 1000)}:${style}>`;
/** The help list on the web-app. */
export const helpUrl = (origin) => `${origin}/#/siege`;
/** The post with the link; the button below it opens the list. */
export function helpEmbed(h) {
    const need = h.members === null ? "The list shows who needs a squad." : `**${h.members === 1 ? "1 member needs" : `${h.members} members need`} a squad.**`;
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
export const isOldSiegeButton = (customId) => /^siege(-out|-part|-result|-form)?:/.test(customId);
//# sourceMappingURL=siege.js.map