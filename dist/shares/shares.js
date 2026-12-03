import { cut, short } from "../cards/format.js";
export const SHARE_COLOR = 0xb0380c;
/** The answer of `newShares`, or null when it is not a list (a sheet, or an older web-app). Bad entries are dropped. */
export function readNewShares(answer) {
    if (!Array.isArray(answer))
        return null;
    const text = (v) => (typeof v === "string" ? v : "");
    return answer.flatMap((a) => {
        const r = (a ?? {});
        const id = Number(r.id);
        const path = text(r.path);
        if (!Number.isInteger(id) || id <= 0 || !path.startsWith("/"))
            return [];
        return [
            {
                id,
                sharer: text(r.sharer),
                created: text(r.created),
                power: typeof r.power === "number" ? r.power : null,
                purpose: text(r.purpose),
                question: text(r.question),
                heroes: Array.isArray(r.heroes) ? r.heroes.map(text).filter(Boolean) : [],
                path,
            },
        ];
    });
}
/** The web-app's own address from the members door URL ("https://site/door/members" -> "https://site"). */
export function webOrigin(membersUrl) {
    if (!/\/door\/members\/?$/.test(membersUrl))
        return null;
    try {
        return new URL(membersUrl).origin;
    }
    catch {
        return null;
    }
}
/** The card for one shared squad: who asks, what for, the question, the heroes and the link to answer. */
export function shareEmbed(s, origin) {
    const what = s.purpose ? ` (${s.purpose})` : "";
    const facts = [s.heroes.length ? `**Heroes:** ${s.heroes.join(", ")}` : "", s.power !== null ? `**Battle power:** ${short(s.power)}` : ""]
        .filter(Boolean)
        .join("\n");
    return {
        title: cut(`${s.sharer || "A member"} asks about a squad${what}`, 256),
        color: SHARE_COLOR,
        url: `${origin}${s.path}`,
        description: cut([s.question ? `> ${s.question.replace(/\n/g, "\n> ")}` : "", facts, `[Open the squad and answer](${origin}${s.path})`]
            .filter(Boolean)
            .join("\n\n"), 4096),
    };
}
//# sourceMappingURL=shares.js.map