import { z } from "zod";
const num = z.number().nullable();
const farm = z.object({
    key: z.string().min(1),
    player: z.string().min(1),
    kingdom: z.string(),
    location: z.string(),
    seen: z.string(),
    status: z.string(),
    grain: num,
    timber: num,
    herb: num,
    total: z.number(),
    power: num,
    hits: z.number(),
    by: z.string(),
    readyAt: z.string().nullable(),
    note: z.string(),
    reservedBy: z.string().default(""),
    reservedUntil: z.string().nullable().default(null),
});
/** The answer of `farms`, or undefined when Carlos cannot read it. */
export function readFarmList(raw) {
    const parsed = z
        .object({ farms: z.array(farm), cooldownHours: z.number(), reserveMinutes: z.number().default(15) })
        .safeParse(raw);
    return parsed.success ? parsed.data : undefined;
}
/** The answer of `hit` (the farm, now on cooldown) and of `reserve` (the farm, now held). */
export function readHit(raw) {
    const parsed = z.object({ farm }).safeParse(raw);
    return parsed.success ? parsed.data.farm : undefined;
}
/** The answer of `retrace`. */
export function readRetrace(raw) {
    const parsed = z.object({ farm, outcome: z.enum(["moved", "same", "tagged", "gone"]), text: z.string() }).safeParse(raw);
    return parsed.success ? parsed.data : undefined;
}
/** The three lists and menus: the ready farms with the most of one resource. */
export const RESOURCES = ["grain", "timber", "herb"];
/** Farms per resource in the text; the menus offer more. */
export const TOP_EACH = 4;
/** Names listed for reserved and for cooldown farms; the rest only counted. */
const NAMES_SHOWN = 5;
/** Discord allows 25 options in a select menu. */
export const MENU_MAX = 25;
/** 144000000 -> "144M", 8300000 -> "8.3M", 14900 -> "15K". */
export function short(n) {
    const unit = (v, s) => `${v >= 100 ? Math.round(v) : Math.round(v * 10) / 10}${s}`;
    if (n >= 1e9)
        return unit(n / 1e9, "B");
    if (n >= 1e6)
        return unit(n / 1e6, "M");
    if (n >= 1e3)
        return `${Math.round(n / 1e3)}K`;
    return String(n);
}
/** "grain 144M · timber 102M · herb 114M": each resource the report showed, never a total. */
function resources(f) {
    return RESOURCES.filter((r) => f[r] !== null)
        .map((r) => `${r} ${short(f[r])}`)
        .join(" · ");
}
function place(f) {
    return [f.kingdom ? `#${f.kingdom}` : "", f.location].filter(Boolean).join(" ") || "unknown";
}
/** The ready farms that showed this resource, the most first. */
function richest(list, resource) {
    const seen = new Set();
    return list.farms
        .filter((f) => {
        if (f.status !== "Ready" || !(f[resource] ?? 0) || seen.has(f.key))
            return false;
        seen.add(f.key);
        return true;
    })
        .sort((a, b) => (b[resource] ?? 0) - (a[resource] ?? 0));
}
/** One line of a list: number, name, the three resources, power, then where and since when. */
function farmLine(f, i) {
    const power = f.power ? ` · power ${short(f.power)}` : "";
    const res = resources(f);
    return `${i + 1}. **${f.player}**${res ? ` ${res}` : ""}${power}\n   ${place(f)} · ${f.seen}`;
}
/** "Luzia1 by Ali until 04:15, kharap ... and 3 more". */
function names(farms, line) {
    const more = farms.length > NAMES_SHOWN ? ` and ${farms.length - NAMES_SHOWN} more` : "";
    return farms.slice(0, NAMES_SHOWN).map(line).join(", ") + more;
}
/** "2026-11-25 04:15" -> "04:15": the day is clear for a hold of minutes or a cooldown of hours. */
function clock(at) {
    return at ? (at.split(" ")[1] ?? at) : "?";
}
/**
 * Discord text of the list: per resource the ready farms with the most of it, then who holds a farm and which
 * rest on cooldown; gone and tagged ones only counted.
 */
export function farmsText(list, top = TOP_EACH) {
    const ready = list.farms.filter((f) => f.status === "Ready");
    const held = list.farms.filter((f) => f.status === "Reserved");
    const cooling = list.farms.filter((f) => f.status === "Cooldown");
    const lost = list.farms.length - ready.length - held.length - cooling.length;
    if (!ready.length && !held.length && !cooling.length) {
        return lost
            ? `No farms right now: ${lost} gone or in an alliance. Send new scout reports of players without an alliance tag.`
            : "No farms yet. Send scout reports of players without an alliance tag: Carlos lists them here once they are read.";
    }
    const parts = [
        `**Farms**: ${ready.length} ready, ${held.length} reserved, ${cooling.length} on cooldown` +
            `${lost ? `, ${lost} gone or tagged` : ""}. A hit rests a farm for ${list.cooldownHours} h.`,
    ];
    for (const r of RESOURCES) {
        const best = richest(list, r).slice(0, top);
        if (best.length)
            parts.push(`\n**Most ${r}**\n${best.map(farmLine).join("\n")}`);
    }
    if (held.length)
        parts.push(`\n**Reserved**: ${names(held, (f) => `${f.player} by ${f.reservedBy} until ${clock(f.reservedUntil)}`)}`);
    if (cooling.length) {
        parts.push(`${held.length ? "" : "\n"}**On cooldown**: ${names(cooling, (f) => `${f.player} until ${clock(f.readyAt)}${f.by ? ` (${f.by})` : ""}`)}`);
    }
    if (ready.length) {
        parts.push(`\nPick the farm you attack in a menu below: it is reserved for you for ${list.reserveMinutes} minutes. ` +
            "Press **Hit** when you attack: then it goes on cooldown.");
    }
    return parts.join("\n");
}
/** The options of one menu: the ready farms with the most of `resource`, each key once (Discord refuses repeats). */
export function farmOptions(list, resource) {
    return richest(list, resource)
        .slice(0, MENU_MAX)
        .map((f) => ({
        label: `${f.player} · ${resource} ${short(f[resource] ?? 0)}`.slice(0, 100),
        value: f.key.slice(0, 100),
        description: `${resources(f)} · ${place(f)}`.slice(0, 100),
    }));
}
/** The message about one farm after a pick, a hit or a retrace: where to go, and the state. */
export function farmCard(f, headline) {
    const res = resources(f);
    const lines = [headline, `**${f.player}** at **${place(f)}** (${f.seen})`];
    if (res || f.power)
        lines.push(`${res}${f.power ? `${res ? " · " : ""}power ${short(f.power)}` : ""}`);
    if (f.status === "Reserved") {
        lines.push(`Reserved for ${f.reservedBy} until ${f.reservedUntil ?? "?"} server time. Press **Hit** when you attack.`);
    }
    else if (f.status === "Cooldown") {
        lines.push(`On cooldown until ${f.readyAt ?? "?"} server time${f.by ? `, hit by ${f.by}` : ""}.`);
    }
    else if (f.status !== "Ready")
        lines.push(`Marked ${f.status}${f.note ? ` ${f.note}` : ""}.`);
    if (f.status !== "Tagged")
        lines.push("Not there? Press **Gone? Retrace**: the tracker finds where it went.");
    return lines.join("\n");
}
//# sourceMappingURL=farms.js.map