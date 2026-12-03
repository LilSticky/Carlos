import { z } from "zod";
import { cut, dayMonth, percent, short } from "./format.js";
import { gearFields, gearPiece, nextStar, optimizeFields, setEvidence } from "./gear.js";
import { skillFields, skillLevels } from "./skills.js";
import { epigraphLines, nextStage, ravenGearLines, readEpigraphs } from "./raven.js";
import { techAdvice } from "./tech.js";
/**
 * The player card: what anyone may know about a player's combat strength. It comes from Alliance Statistics
 * (stats/BotActions.js, action "card"), which leaves out every value it does not know; so does the card. Member
 * KPIs (AD scores, donations, duties) are not part of it: officers see them with /stats.
 */
const num = z.number().optional().catch(undefined);
const str = z.coerce.string().optional().catch(undefined);
const hero = z.object({ hero: z.string(), level: num, stars: num, gear: str, gearQuality: str, skills: str, faction: str });
const squad = z.object({
    n: z.number().catch(0),
    seen: str,
    result: str,
    power: num,
    lineup: num,
    raven: num,
    tech: num,
    curio: num,
    soldier: num,
    hallOfHonor: num,
    gearPower: num,
    skillPower: num,
    lineupBonus: num,
    ravenLevel: num,
    ravenStars: num,
    ravenSkillLevel: num,
    ravenSkillStars: num,
    epigraphs: str,
    factionBonus: str,
    faction: str,
    factionSame: num,
    factionMix: str,
    factionKnown: z.boolean().optional().catch(undefined),
    factionPercent: num,
    troopTier: str,
    heroes: z.array(hero).catch([]),
});
const screenshotSquad = z.object({
    squad: z.coerce.string(),
    might: num,
    heroes: z.array(z.object({ hero: z.string(), level: num, stars: num })).catch([]),
});
/**
 * A row of the vault's Squad Roster (Rosters.js of Alliance Members: a usual squad, an upgrade of one or an
 * older lineup) or of its Top Setups (a lineup that did best for one purpose), same columns.
 */
const rosterRow = z.object({
    group: z.string(),
    setup: z.string(),
    heroes: str,
    factions: str,
    bonus: str,
    power: num,
    powerFrom: str,
    losses: num,
    damage: num,
    seen: str,
    note: str,
});
/** A hero the player was seen with: as last seen, gear and skills per slot as read most often. */
const knownHero = z.object({
    hero: z.string(),
    level: num,
    stars: num,
    faction: str,
    gear: str,
    gearQuality: str,
    gearStars: str,
    skills: str,
    /** The day of the latest battle report that showed the hero's skills. */
    skillsSeen: str,
    seen: str,
    /** The hero's own Skill tab: auto attack/active/ultimate/passive/support levels, their stars, the day, the level cap shown. */
    skillPage: str,
    skillPageStars: str,
    skillPageSeen: str,
    skillCap: num,
});
/** The Raven as last seen in reports; gear: the levels of its eight pieces; heroAtk/Def/Hp: its boost to every hero. */
const ravenInfo = z.object({
    power: num,
    level: num,
    stars: num,
    skillLevel: num,
    skillStars: num,
    evolve: num,
    epigraphStar: num,
    epigraphs: str,
    gear: str,
    heroAtk: num,
    heroDef: num,
    heroHp: num,
    /** The Raven Gear pieces by name with their levels, upper row then lower row. */
    gearPieces: z.array(z.object({ piece: z.string(), level: z.coerce.string() })).catch([]),
    seen: str,
});
/** What to field against today's Demon King Blight (web-app intel/king.ts KingAdvice). */
const demonKing = z.object({
    day: z.string().catch(""),
    nextDay: z.boolean().catch(false),
    form: z.string().catch(""),
    counter: z.string().catch(""),
    lineup: z
        .array(z.object({ hero: z.string(), faction: str, might: num, mightUnknown: z.boolean().catch(false), front: z.boolean().catch(false), why: str }))
        .catch([]),
    from: z.string().catch(""),
    bonus: num,
    counterHeroes: num,
    estimate: z.number().nullable().catch(null),
    estimateHits: num,
    best: z.object({ damage: z.number(), day: z.string().catch(""), heroes: z.array(z.string()).catch([]) }).nullable().catch(null),
    bestToday: z.number().nullable().catch(null),
    thresholds: z
        .object({
        best: z.number().catch(0), reached: z.number().catch(0), of: z.number().catch(0), next: z.number().nullable().catch(null),
        gap: z.number().nullable().catch(null), until: z.string().catch(""), daysLeft: z.number().catch(0),
    })
        .nullable()
        .catch(null),
    tips: z.array(z.string()).catch([]),
});
const player = z.object({
    name: z.string(),
    member: z.boolean().catch(false),
    kingdom: str,
    alliance: str,
    rank: str,
    tracker: z
        .object({ might: num, mightChange30: num, level: num, kills30: num, battleKills: num, battleMightLost: num, mightPlace: num, of: num })
        .optional()
        .catch(undefined),
    readiness: z
        .object({
        score: num,
        bledOut: z.boolean().catch(false),
        /** The barracks fill (0..1) and how sure the sheet is of it: high (a reading of the last day), medium, low (estimate). */
        barracksFill: num,
        barracksCertainty: str,
        /** Share of days seen online in the battle hours; missing while the tracker sends no last-online time. */
        online: num,
        mightPeak: num,
        lastBattle: str,
        lost: num,
        regained: z.coerce.number().optional().catch(undefined),
        why: str,
        updated: str,
    })
        .optional()
        .catch(undefined),
    screenshot: z
        .object({ top3: num, checked: str, date: str, total: num, squads: z.array(screenshotSquad).catch([]) })
        .optional()
        .catch(undefined),
    intel: z
        .object({
        reports: num,
        lastSeen: str,
        location: str,
        bestPower: num,
        top3: num,
        top3Check: str,
        lineup: num,
        raven: num,
        tech: num,
        curio: num,
        soldier: num,
        hallOfHonor: num,
        playerLevel: num,
        ravenLevel: str,
        epigraphs: str,
        faction: str,
        squads: z.array(squad).catch([]),
        arena: z.object({ rank: num, points: num, tier: str, seen: str }).optional().catch(undefined),
        roster: z.array(rosterRow).catch([]),
        setups: z.array(rosterRow).catch([]),
        heroes: z.array(knownHero).catch([]),
        ravenInfo: ravenInfo.optional().catch(undefined),
        techTrees: z.array(z.object({ tree: z.string(), percent: z.number(), seen: str })).catch([]),
        gear: z.array(gearPiece).catch([]),
        demonKing: demonKing.nullable().optional().catch(undefined),
    })
        .optional()
        .catch(undefined),
});
const match = z.object({ name: z.string(), kingdom: str, alliance: str, member: z.boolean().catch(false) });
const answer = z.object({ matches: z.array(match).catch([]), player: player.nullable().catch(null) });
export function readCard(raw) {
    const parsed = answer.safeParse(raw);
    return parsed.success ? parsed.data : undefined;
}
/** Embed colours: our alliance, another alliance, and a warning for a bled-out member. */
export const COLORS = { ours: 0x2e7d32, theirs: 0xb71c1c, bledOut: 0xef8f00, officer: 0x5e35b1 };
export function sideLabel(p) {
    return [p.alliance ? `[${p.alliance}]` : "no alliance", p.kingdom ? `Kingdom #${p.kingdom}` : ""].filter(Boolean).join(" · ");
}
const field = (name, value, inline = true) => value ? [{ name, value: cut(value, 1024), inline }] : [];
const val = (n, f = short) => (n === undefined ? undefined : f(n));
/** "orange 3/orange 3/purple 4/orange 3" -> "3× orange 3, purple 4". */
export function epigraphText(text) {
    if (!text)
        return undefined;
    const counts = new Map();
    for (const e of text.split("/").map((s) => s.trim()).filter(Boolean))
        counts.set(e, (counts.get(e) ?? 0) + 1);
    return [...counts].map(([e, n]) => (n > 1 ? `${n}× ${e}` : e)).join(", ");
}
/** "60/30/40/40" with "red/orange/..." -> "60+ 30 40 40": red gear marked with +. */
export function gearText(gear, quality) {
    if (!gear)
        return "-";
    const q = (quality ?? "").split("/");
    return gear
        .split("/")
        .map((g, i) => `${g}${/red/i.test(q[i] ?? "") ? "+" : ""}`)
        .join(" ");
}
/** The pages of a player card: the overview first, the others behind a button each. */
export const CARD_PAGES = ["overview", "squads", "lineups", "gear", "skills", "tech", "raven", "gearPvp", "gearPve", "skills2", "skills3", "skills4"];
export const PAGE_LABELS = {
    overview: "Overview",
    squads: "Squads",
    lineups: "Event Lineups",
    gear: "Gear",
    tech: "Tech",
    raven: "Raven",
    gearPvp: "Gear for PvP",
    gearPve: "Gear for PvE",
    skills: "Skills",
    skills2: "Skills",
    skills3: "Skills",
    skills4: "Skills",
};
/** The Skills page shows one usual squad: "skills" the first, "skills2" the second and so on (place in usualSquads). */
export function skillsSquad(page) {
    const m = /^skills(\d)?$/.exec(page);
    return m ? Number(m[1] ?? 1) : 0;
}
export const skillsPage = (i) => (i <= 1 ? "skills" : `skills${i}`);
const colorOf = (p) => (p.member ? COLORS.ours : COLORS.theirs);
const lines = (...parts) => parts.filter(Boolean).join("\n");
const dots = (...parts) => parts.filter(Boolean).join(" · ");
const fieldOf = (name, value) => (value ? [{ name, value: cut(value, 1024) }] : []);
/** The overview: tracker values, combat readiness and what reports tell, one block each, stacked. */
function overviewEmbed(p, matches) {
    const t = p.tracker, r = p.readiness, i = p.intel;
    const level = t?.level ?? i?.playerLevel;
    const head = dots(p.member && p.rank ? p.rank : "", level !== undefined ? `Level ${level}` : "", i?.faction ?? "");
    const fields = [
        ...fieldOf("Might", dots(t?.might !== undefined && `**${short(t.might)}**`, t?.mightPlace !== undefined && `#${t.mightPlace} of ${t.of ?? "?"} in the alliance`, t?.mightChange30 !== undefined && `${percent(t.mightChange30)} in 30 days`)),
        ...fieldOf("Fights", dots(t?.kills30 !== undefined && `Kills in 30 days **${short(t.kills30)}**`, t?.battleKills !== undefined && `in battle **${short(t.battleKills)}**`, t?.battleMightLost !== undefined && `Might lost in battle **${short(t.battleMightLost)}**`)),
    ];
    if (r?.score !== undefined) {
        const regained = r.lost && r.regained !== undefined ? `, ${percent(r.regained / r.lost, false)} back` : "";
        fields.push(...fieldOf("Combat readiness", lines(dots(`**${r.score}**/100`, 
        // one number for the barracks, with how sure it is; never the working behind it
        r.barracksFill !== undefined &&
            `${r.bledOut ? "Bled out: " : ""}barracks ${percent(r.barracksFill, false)} full${r.barracksCertainty ? ` (certainty ${r.barracksCertainty})` : ""}`, r.barracksFill === undefined && r.bledOut && "Bled out", r.online !== undefined && `online at battle time ${percent(r.online, false)} of days`), dots(r.mightPeak !== undefined && `Might peak since the battle ${short(r.mightPeak)}`, r.lastBattle && `last battle ${r.lastBattle}${r.lost ? `: lost ${short(r.lost)}${regained}` : ""}`))));
    }
    const top3 = i?.top3 ?? p.screenshot?.top3;
    fields.push(...fieldOf("From reports", lines(dots(i?.bestPower !== undefined && `Best battle power **${short(i.bestPower)}**`, top3 !== undefined && `Top 3 squads **${short(top3)}**`, i?.lineup !== undefined && `Lineup ${short(i.lineup)}`), dots(i?.curio !== undefined && `Curio ${short(i.curio)}`, i?.soldier !== undefined && `Soldier ${short(i.soldier)}`, i?.hallOfHonor !== undefined && `Hall of Honor ${short(i.hallOfHonor)}`), i?.arena?.rank !== undefined && dots(`Arena #${i.arena.rank}`, i.arena.points !== undefined && `${short(i.arena.points)} points`, i.arena.tier), !p.member && i?.location && `Last seen at ${i.location}`)));
    const others = matches.filter((m) => m.name !== p.name).slice(0, 8);
    if (others.length)
        fields.push(...fieldOf("Also found", others.map((m) => `${m.name} (${sideLabel(m)})`).join(", ")));
    const sources = [
        t || r ? `Tracker ${r?.updated ?? ""}`.trim() : "",
        i?.reports ? `${i.reports} report${i.reports === 1 ? "" : "s"}, last ${i.lastSeen ?? "?"} server time` : "",
        p.screenshot?.date ? `squad screenshot ${p.screenshot.date}` : "",
    ].filter(Boolean);
    return {
        color: p.member ? (r?.bledOut ? COLORS.bledOut : COLORS.ours) : COLORS.theirs,
        author: { name: sideLabel(p) },
        title: p.name,
        description: lines(head, !fields.length && "Nothing known yet: no tracker values, squad screenshots or reports.") || undefined,
        fields,
        footer: sources.length ? { text: sources.join(" · ") } : undefined,
    };
}
/**
 * The faction bonus of a squad, worked out from its heroes' factions by the sheet (3 of one faction 10%, 4 15%,
 * 5 20%), with the Might it adds when a report showed it: "20% · 5 Warlock · +2.1M Might". With a hero's faction
 * unknown the bonus may be higher. Without heroes: the percentage the report wrote, if any.
 */
export function factionBonusText(s) {
    const might = s.lineupBonus ? ` · +${short(s.lineupBonus)} Might` : "";
    if (s.factionPercent === undefined || !s.factionMix)
        return s.factionBonus ? `${s.factionBonus}${might}` : undefined;
    const pct = `${s.factionPercent}%${s.factionKnown === false && (s.factionSame ?? 0) < 5 ? " or more" : ""}`;
    return `${pct} · ${s.factionMix}${might}`;
}
/** What a setup is ranked by, and its number: soldiers lost (fewer is better), damage or power of one kind. */
function rosterScore(r) {
    if (/bait|fewest/i.test(r.setup))
        return { kind: "losses", n: r.losses, lower: true };
    if (r.group === "Demon King" || /damage/i.test(r.setup) || /most damage/i.test(r.note ?? ""))
        return { kind: "damage", n: r.damage, lower: false };
    return { kind: `power ${r.powerFrom ?? ""}`, n: r.power, lower: false };
}
/**
 * The one setup of a purpose the card shows: the best among the rows ranked the same way as the first (the
 * sheet puts the main criterion first).
 */
function bestOfPurpose(rows) {
    const kind = rows[0] && rosterScore(rows[0]).kind;
    return rows
        .filter((r) => rosterScore(r).kind === kind)
        .reduce((best, r) => {
        const a = rosterScore(r), b = best && rosterScore(best);
        if (!b || b.n === undefined)
            return r;
        if (a.n === undefined)
            return best;
        return (a.lower ? a.n < b.n : a.n > b.n) ? r : best;
    }, undefined);
}
/** What a setup is ranked by: damage, soldiers lost, or power ("-" when no report showed it). */
function rosterValue(r) {
    if (/bait|fewest/i.test(r.setup))
        return r.losses !== undefined ? `${r.losses.toLocaleString("en-US")} lost` : "-";
    if (r.group === "Demon King" || /damage/i.test(r.setup) || /most damage/i.test(r.note ?? ""))
        return r.damage !== undefined ? `${short(r.damage)} damage` : "-";
    if (r.power === undefined)
        return "-";
    return /might/i.test(r.powerFrom ?? "") ? `${short(r.power)} Might` : short(r.power);
}
/** "Annie 140 9*, Bruno 120" -> one hero per line, "Annie · Lv 140 · 9★". */
function heroLines(text) {
    if (!text)
        return "-# heroes not seen";
    return text
        .split(", ")
        .map((h) => {
        const m = /^(.*?)(?: (\d+))?(?: (\d+)\*)?$/.exec(h.trim());
        if (!m)
            return h;
        return [m[1], m[2] ? `Lv ${m[2]}` : "", m[3] ? `${m[3]}★` : ""].filter(Boolean).join(" · ");
    })
        .join("\n");
}
/** "Annie 140 9*, Bruno 120" -> ["Annie", "Bruno"]. */
export function heroNames(text) {
    return text ? text.split(", ").map((h) => h.replace(/(?: \d+)?(?: \d+\*)?$/, "").trim()).filter(Boolean) : [];
}
const groupOf = (rows, group) => rows.filter((r) => r.group === group);
/** Rows grouped by `keyOf`, in the order they come. */
function groupBy(rows, keyOf) {
    const out = new Map();
    for (const r of rows)
        out.set(keyOf(r), [...(out.get(keyOf(r)) ?? []), r]);
    return out;
}
/** The player's usual squads, in order, as hero names (the squad editor works on these). */
export function usualSquads(p) {
    const rows = groupOf(p.intel?.roster ?? [], "Usual squads");
    if (rows.length)
        return rows.map((r) => heroNames(r.heroes));
    return (p.screenshot?.squads ?? []).map((q) => q.heroes.map((h) => h.hero));
}
/** A player has four squads. */
export const SQUAD_SLOTS = 4;
/**
 * The game's number of each usual squad, in the order of usualSquads: 1 to 4, or 0 while nobody saw it ("Squad ?"
 * in the Squad Roster). The sheet never guesses one: the fourth squad is often the second strongest.
 */
export function squadNumbers(p) {
    const no = (text) => {
        const m = /^Squad (\d+)\s*$/.exec(text.trim());
        return m && Number(m[1]) >= 1 && Number(m[1]) <= SQUAD_SLOTS ? Number(m[1]) : 0;
    };
    const rows = groupOf(p.intel?.roster ?? [], "Usual squads");
    if (rows.length)
        return rows.map((r) => no(r.setup));
    return (p.screenshot?.squads ?? []).map((q) => no(`Squad ${q.squad}`));
}
/** "Squad 2"; "Squad ? (Annie)" for one whose number is not known, so two of them stay apart. */
export function squadName(no, heroes) {
    return no >= 1 ? `Squad ${no}` : `Squad ?${heroes[0] ? ` (${heroes[0]})` : ""}`;
}
/** The names of the usual squads, in the order of usualSquads. */
export function squadNames(p) {
    const nos = squadNumbers(p);
    return usualSquads(p).map((h, i) => squadName(nos[i] ?? 0, h));
}
/** Every hero the sheets know the player has: the squads' heroes first, then the others by level. */
export function heroPool(p) {
    const out = new Map();
    const known = new Map((p.intel?.heroes ?? []).map((h) => [h.hero.toLowerCase(), h]));
    for (const name of usualSquads(p).flat())
        out.set(name.toLowerCase(), known.get(name.toLowerCase()) ?? { hero: name });
    [...known.values()]
        .sort((a, b) => (b.level ?? 0) - (a.level ?? 0) || a.hero.localeCompare(b.hero))
        .forEach((h) => out.set(h.hero.toLowerCase(), out.get(h.hero.toLowerCase()) ?? h));
    return [...out.values()];
}
/** The everyday squads, stacked: each with its heroes, then the latest upgrades as shoutouts. */
function squadsEmbed(p) {
    const rows = p.intel?.roster ?? [];
    const usual = groupOf(rows, "Usual squads");
    const setBy = usual.map((r) => /^Set by ([^;(]+)/.exec(r.note ?? "")?.[1]?.trim()).find(Boolean);
    const fields = usual.map((r) => ({
        name: dots(r.setup, rosterValue(r) !== "-" && rosterValue(r), r.bonus && `${r.bonus} bonus`),
        value: cut(heroLines(r.heroes), 1024),
    }));
    if (!usual.length) {
        for (const q of p.screenshot?.squads ?? []) {
            fields.push({
                name: dots(`Squad ${q.squad}`, q.might !== undefined && `${short(q.might)} Might`),
                value: cut(q.heroes.map((h) => dots(h.hero, h.level !== undefined && `Lv ${h.level}`, h.stars !== undefined && `${h.stars}★`)).join("\n") || "-", 1024),
            });
        }
    }
    const ups = groupOf(rows, "Recent upgrades").map((r) => `↑ **${r.setup}** · ${(r.note ?? "upgraded").replace(/ -> /g, " → ")}${r.seen ? ` · ${dayMonth(r.seen)}` : ""}`);
    fields.push(...fieldOf("Recent upgrades", ups.join("\n")));
    const about = usual.length
        ? setBy
            ? `-# As ${setBy} set them, until a newer report shows a squad changed.`
            : "-# The four squads fielded most outside events, no hero in two of them, numbered as a screen or the player showed. Squad ? until then."
        : `-# From the squad screenshot${p.screenshot?.date ? ` of ${p.screenshot.date}` : ""}.`;
    return { color: colorOf(p), title: `${p.name} · Squads`, description: about, fields: fields.slice(0, 25) };
}
/** Purposes of the Top Setups tab the card leaves out: an Undead Siege needs no squads of its own there. */
const SETUPS_NOT_ON_CARD = new Set(["Undead Siege"]);
/** Each Demon King form takes 50% more damage from heroes of one faction (a player compendium, confirmed by the alliance). */
const DK_WEAK_TO = { Warrior: "Ranger", Ranger: "Warlock", Warlock: "Warrior" };
/** Heroes that raise a squad's damage against monsters when it is of their faction. */
const DK_HELPERS = { Warrior: ["Claire", "Celia"], Ranger: ["Ash"], Warlock: ["Stellar"] };
/**
 * What a Demon King lineup could do better: the faction that deals 50% more to that form, and the helpers such a
 * squad should have. Tanks are not asked for: a Demon King fight is scored by damage alone. `form`: "vs Warrior form".
 */
export function demonKingCheck(form, factions, heroes) {
    const f = /vs (\w+) form/.exec(form)?.[1];
    const weak = f ? DK_WEAK_TO[f] : undefined;
    if (!weak)
        return [];
    const main = /\d+\s+(Warrior|Ranger|Warlock)/.exec(factions ?? "")?.[1];
    const has = (h) => heroes.some((x) => x.toLowerCase() === h.toLowerCase());
    const out = [];
    if (main && main !== weak)
        out.push(`${weak} heroes deal 50% more to the ${f} form; this lineup is mostly ${main}.`);
    const missing = (DK_HELPERS[weak] ?? []).filter((h) => !has(h));
    if (missing.length && (!main || main === weak))
        out.push(`Key helper for a ${weak} squad here: ${missing.join(" or ")} (more damage against monsters).`);
    if (!has("Harper") && !has("Bell"))
        out.push("Harper or Bell (from 6★, ultimate Lv 10) raise the team's damage.");
    return out;
}
/**
 * The Demon King advice of the web-app as one field: today's form and the faction that deals +50%, the five heroes
 * to field (front first) with why, the estimate of one hit, the best hit against the next damage reward and the
 * days left to claim, then the guides' tips.
 */
export function demonKingField(k) {
    const out = [];
    if (k.counter)
        out.push(`${k.counter} heroes deal 50% more to it.`);
    const facts = [
        k.estimate !== null ? `One hit about **${short(k.estimate)}**` : "",
        k.best ? `best so far **${short(k.best.damage)}** (${dayMonth(k.best.day)})` : "",
        k.bonus ? `lineup bonus ${k.bonus}%` : "",
    ].filter(Boolean);
    if (facts.length)
        out.push(facts.join(", ") + ".");
    const t = k.thresholds;
    if (t && t.daysLeft > 0) {
        out.push(t.next !== null
            ? `Next damage reward at **${short(t.next)}**: ${short(t.gap ?? 0)} to go (${t.reached} of ${t.of} reached). ` +
                `Claim until ${dayMonth(t.until)}, ${t.daysLeft === 1 ? "last day today" : `${t.daysLeft} days left`}.`
            : `All ${t.of} damage rewards reached: claim them until ${dayMonth(t.until)}.`);
    }
    for (const h of k.lineup) {
        const might = h.mightUnknown || !h.might ? "" : ` ${short(h.might)}`;
        out.push(`${h.front ? "Front" : "Back"}: **${h.hero}**${might}${h.why ? ` (${h.why})` : ""}`);
    }
    for (const tip of k.tips)
        out.push(`-# ${tip}`);
    return { name: `Demon King ${k.nextDay ? "tomorrow" : "today"}: ${k.form} form`, value: cut(out.join("\n"), 1024) };
}
/**
 * The lineups that did best per purpose (Top Setups of the vault), kept apart from the everyday squads: the one
 * that did best for each purpose (bestOfPurpose), one per form of the Demon King Blight. A lineup that is the
 * best for several purposes is shown once, with each of them.
 */
function lineupsEmbed(p) {
    const rows = (p.intel?.setups ?? []).filter((r) => !SETUPS_NOT_ON_CARD.has(r.group));
    const label = (r) => r.setup.replace(/ \d+$/, "");
    // "Fewest losses" and "Most damage" only repeat the value: the note says where instead (or nothing)
    const what = (r) => /^(fewest losses|most damage)$/i.test(label(r)) ? (r.note ?? "").replace(/^\w/, (c) => c.toLowerCase()) : label(r);
    const best = [];
    for (const [group, list] of groupBy(rows, (r) => r.group)) {
        for (const part of group === "Demon King" ? groupBy(list, label).values() : [list]) {
            const r = bestOfPurpose(part);
            if (r)
                best.push(r);
        }
    }
    const fields = [];
    for (const same of groupBy(best, (r) => r.heroes || `unseen ${r.group} ${label(r)}`).values()) {
        const groups = [...new Set(same.map((r) => r.group))];
        const text = same.map((r) => `${groups.length > 1 ? `${r.group}: ` : ""}**${rosterValue(r)}** ${what(r)}`.trim());
        const checks = same.filter((r) => r.group === "Demon King").flatMap((r) => demonKingCheck(label(r), r.factions, heroNames(r.heroes)));
        fields.push({ name: groups.join(" · "), value: cut([...text, heroLines(same[0].heroes), ...[...new Set(checks)].map((c) => `-# ${c}`)].join("\n"), 1024) });
    }
    const king = p.intel?.demonKing;
    if (king?.lineup.length)
        fields.unshift(demonKingField(king));
    return {
        color: colorOf(p),
        title: `${p.name} · Event Lineups`,
        description: "-# The lineup that did best for each purpose or event, compared only with lineups of the same kind.",
        fields: fields.slice(0, 25),
    };
}
const GEAR_SLOTS = ["Sword", "Armor", "Gloves", "Boots"];
/** "60/30/40/40" with quality and stars -> "Sword 60 red 3★ · Armor 30 orange ..." (slots never read left out). */
export function gearPieces(h) {
    const level = (h.gear ?? "").split("/"), quality = (h.gearQuality ?? "").split("/"), stars = (h.gearStars ?? "").split("/");
    return GEAR_SLOTS.map((slot, i) => {
        const q = (quality[i] ?? "").trim();
        const parts = [level[i]?.trim(), q && !/grey|gray/i.test(q) ? q : "", Number(stars[i]) > 0 ? `${Number(stars[i])}★` : ""].filter(Boolean);
        return parts.length ? `${slot} ${parts.join(" ")}` : "";
    })
        .filter(Boolean)
        .join(" · ");
}
/** The heroes of the usual squads, in squad order. */
const squadHeroes = (p) => usualSquads(p).flat();
/** The faction of the player's first usual squad ("5 Warlock", "4 Ranger, 1 Warrior" -> the first named). */
export function mainFaction(p) {
    const row = (p.intel?.roster ?? []).find((r) => r.group === "Usual squads");
    return /\d+\s+(Warrior|Ranger|Warlock)/.exec(row?.factions ?? "")?.[1] ?? p.intel?.faction?.match(/Warrior|Ranger|Warlock/)?.[0];
}
/** The highest troop tier any report showed for the player (10 for T10). */
function troopTier(p) {
    const tiers = (p.intel?.squads ?? []).map((s) => Number(/(\d+)/.exec(s.troopTier ?? "")?.[1])).filter((n) => n > 0);
    return tiers.length ? Math.max(...tiers) : undefined;
}
/**
 * The gear per hero: each usual squad, then the other heroes; the set worn against players, and the pieces a hero
 * swaps in against monsters (Hero Gear of the vault). Then the next star to buy, and set against set what the
 * reports showed. Without the tab yet: each hero's gear as read most often.
 */
function gearEmbed(p) {
    const pieces = p.intel?.gear ?? [];
    const squads = usualSquads(p);
    let fields;
    if (pieces.length) {
        fields = gearFields(pieces, squads, squadNames(p));
        const star = squads[0] ? nextStar(pieces, squads[0]) : undefined;
        if (star)
            fields.push({ name: "Next star", value: cut(star, 1024) });
        const shown = setEvidence(pieces);
        if (shown.length)
            fields.push({ name: "What the reports showed", value: cut(shown.map((s) => `- ${s}`).join("\n"), 1024) });
    }
    else {
        const heroes = (p.intel?.heroes ?? []).filter((h) => gearPieces(h));
        const order = squadHeroes(p).map((h) => h.toLowerCase());
        heroes.sort((a, b) => ((order.indexOf(a.hero.toLowerCase()) + 1) || 999) - ((order.indexOf(b.hero.toLowerCase()) + 1) || 999));
        fields = [{ name: "Heroes", value: cut(heroes.map((h) => `**${h.hero}**\n${gearPieces(h)}`).join("\n"), 1024) }];
    }
    const seen = (pieces.length ? pieces.map((x) => x.last ?? "") : (p.intel?.heroes ?? []).map((h) => h.seen ?? "")).sort().pop();
    return {
        color: colorOf(p),
        title: `${p.name} · Gear`,
        description: "-# Each piece as read from reports: rarity, level and stars (UR only). PvP: worn in the latest fight against players; PvE: the pieces swapped in against monsters.",
        fields: fields.slice(0, 25),
        footer: seen ? { text: `Latest report with gear: ${seen}` } : undefined,
    };
}
/** The best spread of the known pieces over the squads' heroes, for fights against players or monsters. */
function optimizeEmbed(p, use) {
    const why = use === "PvE"
        ? "Against monsters SSR pieces carry a monster bonus that grows up to Lv.30, so they come before stronger UR pieces. Against the Demon King, give the tanks' pieces to the helpers you swap in."
        : "Against players the SSR monster bonus counts for nothing: rarity, level and stars decide.";
    return {
        color: colorOf(p),
        title: `${p.name} · Gear for ${use}`,
        description: `-# Each hero gets the slots that matter for them first: damage dealers sword and gauntlets, tanks armor and boots, healers armor and boots before gauntlets and sword; the main damage dealer before the second, then the tanks, then the support. ${why}`,
        fields: optimizeFields(p.intel?.gear ?? [], usualSquads(p), use, squadNames(p)).slice(0, 25),
    };
}
/**
 * The skills of one usual squad (`i`, 1-based): which skill levels to raise next and each hero's skills in the order
 * the guides level them, with the levels of the hero's own Skill tab, or of battle reports where there is none.
 */
function skillsEmbed(p, i) {
    const squads = usualSquads(p);
    const n = i >= 1 && i <= squads.length ? i : 1;
    const known = new Map((p.intel?.heroes ?? []).map((h) => [h.hero.toLowerCase(), h]));
    const roles = new Map((p.intel?.gear ?? []).map((g) => [g.hero.toLowerCase(), g.role]));
    const squad = (squads[n - 1] ?? []).map((name) => {
        const h = known.get(name.toLowerCase());
        return { hero: name, stars: h?.stars, role: roles.get(name.toLowerCase()), skillPage: h?.skillPage, skillPageSeen: h?.skillPageSeen, skillCap: h?.skillCap, skills: h?.skills, skillsSeen: h?.skillsSeen };
    });
    const seen = squad.map((h) => h.skillPageSeen ?? "").sort().pop();
    const missing = squad.filter((h) => !skillLevels(h)).length;
    const fromReports = squad.filter((h) => skillLevels(h)?.source === "battle").length;
    const count = (k, what) => `${k === squad.length ? (k === 1 ? "The hero" : "All heroes") : `${k} of ${squad.length} heroes`} ${k === 1 ? "has" : "have"} ${what}`;
    return {
        color: colorOf(p),
        title: `${p.name} · Skills · ${squadNames(p)[n - 1] ?? `Squad ${n}`}`,
        description: lines("-# From player guides: every skill of the squad to Lv 10 first (tanks and supports leave the auto attack), then the damage dealers' key skills to Lv 30, then their other skills, the support's, the tanks'. Stars set the highest level a skill can reach.", missing > 0 && `-# ${count(missing, "no skill levels yet")}: open the hero from the Hero roster, tab **Skill**, and post the screenshot in the upload channel.`, fromReports > 0 && `-# ${count(fromReports, "levels only from battle reports")}, which show skills small and are easily misread: the Skill tab from the Hero roster is more exact.`),
        fields: skillFields(squad).slice(0, 25),
        footer: seen ? { text: `Latest Skill tab: ${seen}` } : undefined,
    };
}
/** The research trees: what is done, every tree, and where to put research time and resources next. */
function techEmbed(p) {
    const trees = p.intel?.techTrees ?? [];
    const tier = troopTier(p), faction = mainFaction(p);
    const advice = techAdvice(trees, tier, faction);
    const done = trees.filter((t) => t.percent >= 100);
    const seen = trees.map((t) => t.seen ?? "").sort().pop();
    const target = (t) => (t.target ? `${t.percent}% → ${t.target}%` : `${t.percent}%`);
    return {
        color: colorOf(p),
        title: `${p.name} · Tech`,
        description: dots(p.intel?.tech !== undefined && `Tech power **${short(p.intel.tech)}**`, tier !== undefined && `T${tier} troops`, faction && `main squad ${faction}`) || undefined,
        fields: [
            ...fieldOf("Completed", done.map((t) => t.tree).join(" · ")),
            ...fieldOf("Trees", trees.filter((t) => t.percent < 100).map((t) => `${t.tree} ${t.percent}%`).join(" · ")),
            ...fieldOf("Research next", advice.next.map((t, i) => `${i + 1}. **${t.tree}** ${target(t)}: ${t.why}`).join("\n")),
            ...fieldOf("Cheap side goals", advice.side.map((t) => `**${t.tree}** ${t.percent}%: ${t.why}`).join("\n")),
            ...fieldOf("Leave for later", advice.later.map((t) => `**${t.tree}** ${target(t)}: ${t.why}`).join("\n")),
        ],
        footer: { text: [seen ? `Tech window of ${seen}` : "", tier === undefined ? "troop tier not seen in reports, so the T10 order is assumed" : "", "economy research does not show in battle reports"].filter(Boolean).join(" · ") },
    };
}
/** The Raven: its two levels, epigraphs told apart with the next to star, and its gear by name. */
function ravenEmbed(p) {
    const i = p.intel, r = i?.ravenInfo;
    const level = r?.level ?? Number(/(\d+)/.exec(i?.ravenLevel ?? "")?.[1] ?? NaN);
    const ep = epigraphLines(readEpigraphs(r?.epigraphs ?? i?.epigraphs), mainFaction(p));
    const fields = [
        ...fieldOf("Raven", dots((r?.power ?? i?.raven) !== undefined && `Power **${short(r?.power ?? i?.raven)}**`, Number.isFinite(level) && `Level ${level}`, r?.evolve !== undefined && `Evolve ${r.evolve} (next stage at ${nextStage(r.evolve)})`)),
        ...fieldOf("Epigraphs", [...ep.lines, ep.next ? `Next star: ${ep.next}` : ""].filter(Boolean).join("\n")),
        ...fieldOf("Raven gear", ravenGearLines(r?.gearPieces)),
        ...fieldOf("Boost to every hero", dots(r?.heroAtk !== undefined && `ATK ${short(r.heroAtk)}`, r?.heroDef !== undefined && `DEF ${short(r.heroDef)}`, r?.heroHp !== undefined && `HP ${short(r.heroHp)}`)),
    ];
    return { color: colorOf(p), title: `${p.name} · Raven`, fields, footer: r?.seen ? { text: `As seen ${r.seen}` } : undefined };
}
/** Whether a page has anything to show (its button is greyed out otherwise). */
export function pageAvailable(p, page) {
    const i = p.intel;
    switch (page) {
        case "overview":
            return true;
        case "squads":
            return usualSquads(p).length > 0;
        case "lineups":
            return (i?.setups ?? []).some((r) => !SETUPS_NOT_ON_CARD.has(r.group)) || !!i?.demonKing?.lineup.length;
        case "gear":
            return (i?.gear ?? []).length > 0 || (i?.heroes ?? []).some((h) => gearPieces(h));
        case "gearPvp":
        case "gearPve":
            return (i?.gear ?? []).length > 0 && usualSquads(p).length > 0;
        case "skills":
            return usualSquads(p).length > 0;
        case "skills2":
        case "skills3":
        case "skills4":
            return usualSquads(p).length >= skillsSquad(page);
        case "tech":
            return (i?.techTrees ?? []).length > 0;
        case "raven":
            return !!(i?.ravenInfo && Object.keys(i.ravenInfo).length) || i?.raven !== undefined || !!i?.ravenLevel || !!i?.epigraphs;
    }
}
/** The embed of one page of the card. */
export function cardPage(answer, page) {
    const p = answer.player;
    if (!p)
        return [];
    const build = {
        overview: () => overviewEmbed(p, answer.matches),
        squads: () => squadsEmbed(p),
        lineups: () => lineupsEmbed(p),
        gear: () => gearEmbed(p),
        tech: () => techEmbed(p),
        raven: () => ravenEmbed(p),
        gearPvp: () => optimizeEmbed(p, "PvP"),
        gearPve: () => optimizeEmbed(p, "PvE"),
        skills: () => skillsEmbed(p, 1),
        skills2: () => skillsEmbed(p, 2),
        skills3: () => skillsEmbed(p, 3),
        skills4: () => skillsEmbed(p, 4),
    };
    return [build[page]()];
}
/** The overview with the squads below it, for cards without buttons (/tracker). */
export function cardEmbeds(answer) {
    const p = answer.player;
    if (!p)
        return [];
    return [overviewEmbed(p, answer.matches), ...(pageAvailable(p, "squads") ? [squadsEmbed(p)] : [])];
}
/** The characters Discord counts against its 6000 per message: title, description, fields, footer, author. */
export function embedText(e) {
    const fields = (e.fields ?? []).reduce((a, f) => a + f.name.length + f.value.length, 0);
    return (e.title ?? "").length + (e.description ?? "").length + fields + (e.footer?.text ?? "").length + (e.author?.name ?? "").length;
}
//# sourceMappingURL=card.js.map