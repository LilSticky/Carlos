import type { APIEmbed, APIEmbedField } from "discord.js";
import { z } from "zod";
import { cut, dayMonth, percent, short, table } from "./format.js";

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
export type CardRosterRow = z.infer<typeof rosterRow>;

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
    .object({ score: num, bledOut: z.boolean().catch(false), mightPeak: num, lastBattle: str, lost: num, regained: z.coerce.number().optional().catch(undefined), why: str, updated: str })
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
    })
    .optional()
    .catch(undefined),
});
export type CardPlayer = z.infer<typeof player>;

const match = z.object({ name: z.string(), kingdom: str, alliance: str, member: z.boolean().catch(false) });
export type CardMatch = z.infer<typeof match>;

const answer = z.object({ matches: z.array(match).catch([]), player: player.nullable().catch(null) });
export type CardAnswer = z.infer<typeof answer>;

export function readCard(raw: unknown): CardAnswer | undefined {
  const parsed = answer.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

/** Embed colours: our alliance, another alliance, and a warning for a bled-out member. */
export const COLORS = { ours: 0x2e7d32, theirs: 0xb71c1c, bledOut: 0xef8f00, officer: 0x5e35b1 } as const;

export function sideLabel(p: { kingdom?: string | undefined; alliance?: string | undefined }): string {
  return [p.alliance ? `[${p.alliance}]` : "no alliance", p.kingdom ? `Kingdom #${p.kingdom}` : ""].filter(Boolean).join(" · ");
}

const field = (name: string, value: string | undefined, inline = true): APIEmbedField[] =>
  value ? [{ name, value: cut(value, 1024), inline }] : [];
const val = (n: number | undefined, f: (n: number) => string = short) => (n === undefined ? undefined : f(n));

/** "Lv.125 5★ · skill Lv.125 4★" from a squad sighting. */
function ravenText(s: z.infer<typeof squad> | undefined, fallback: string | undefined): string | undefined {
  if (!s || s.ravenLevel === undefined) return fallback?.replace(/(\d)\*/g, "$1★");
  const skill = s.ravenSkillLevel !== undefined ? ` · skill Lv.${s.ravenSkillLevel}${s.ravenSkillStars !== undefined ? ` ${s.ravenSkillStars}★` : ""}` : "";
  return `Lv.${s.ravenLevel}${s.ravenStars !== undefined ? ` ${s.ravenStars}★` : ""}${skill}`;
}

/** "orange 3/orange 3/purple 4/orange 3" -> "3× orange 3, purple 4". */
export function epigraphText(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const counts = new Map<string, number>();
  for (const e of text.split("/").map((s) => s.trim()).filter(Boolean)) counts.set(e, (counts.get(e) ?? 0) + 1);
  return [...counts].map(([e, n]) => (n > 1 ? `${n}× ${e}` : e)).join(", ");
}

/** "60/30/40/40" with "red/orange/..." -> "60+ 30 40 40": red gear marked with +. */
export function gearText(gear: string | undefined, quality: string | undefined): string {
  if (!gear) return "-";
  const q = (quality ?? "").split("/");
  return gear
    .split("/")
    .map((g, i) => `${g}${/red/i.test(q[i] ?? "") ? "+" : ""}`)
    .join(" ");
}

function profileEmbed(p: CardPlayer, matches: readonly CardMatch[]): APIEmbed {
  const t = p.tracker, r = p.readiness, i = p.intel;
  const latest = i?.squads.reduce<z.infer<typeof squad> | undefined>((a, s) => (!a || (s.seen ?? "") > (a.seen ?? "") ? s : a), undefined);
  const level = t?.level ?? i?.playerLevel;
  const head = [p.member && p.rank ? p.rank : "", level !== undefined ? `Level ${level}` : "", i?.faction ?? ""].filter(Boolean).join(" · ");
  const fields: APIEmbedField[] = [
    ...field("Might", val(t?.might)),
    ...field("Place in the alliance", t?.mightPlace ? `#${t.mightPlace} of ${t.of ?? "?"}` : undefined),
    ...field("Might, 30 days", val(t?.mightChange30, (n) => percent(n))),
    ...field("Kills, 30 days", val(t?.kills30)),
    ...field("Kills in battle", val(t?.battleKills)),
    ...field("Might lost in battle", val(t?.battleMightLost)),
  ];
  if (r?.score !== undefined) {
    const regained = r.lost && r.regained !== undefined ? `, ${percent(r.regained / r.lost, false)} back` : "";
    fields.push(
      ...field("Combat readiness", `**${r.score}**/100${r.bledOut ? " · bled out" : ""}`),
      ...field("Might peak since the battle", val(r.mightPeak)),
      ...field("Last battle", r.lastBattle ? `${r.lastBattle}${r.lost ? `: lost ${short(r.lost)}${regained}` : ""}` : undefined),
    );
  }
  if (i) {
    fields.push(
      ...field("Best battle power", val(i.bestPower)),
      ...field("Top 3 squads", i.top3 !== undefined ? short(i.top3) : p.screenshot?.top3 !== undefined ? short(p.screenshot.top3) : undefined),
      ...field("Lineup power", val(i.lineup)),
      ...field("Raven", ravenText(latest, i.ravenLevel)),
      ...field("Tech", val(i.tech)),
      ...field("Curio", val(i.curio)),
      ...field("Soldier", val(i.soldier)),
      ...field("Hall of Honor", val(i.hallOfHonor)),
      ...field("Epigraphs", epigraphText(i.epigraphs)),
    );
    if (i.arena?.rank) {
      fields.push(...field("Arena", `#${i.arena.rank}${i.arena.points ? ` · ${short(i.arena.points)} points` : ""}${i.arena.tier ? ` · ${i.arena.tier}` : ""}`));
    }
    if (!p.member) fields.push(...field("Last seen at", i.location));
  } else if (p.screenshot?.top3 !== undefined) {
    fields.push(...field("Top 3 squads", short(p.screenshot.top3)));
  }
  if (r?.why) fields.push(...field("Readiness, in short", r.why, false));
  const others = matches.filter((m) => m.name !== p.name).slice(0, 8);
  if (others.length) fields.push(...field("Also found", others.map((m) => `${m.name} (${sideLabel(m)})`).join(", "), false));

  const sources = [
    t || r ? `Tracker ${r?.updated ?? ""}`.trim() : "",
    i?.reports ? `${i.reports} report${i.reports === 1 ? "" : "s"}, last ${i.lastSeen ?? "?"} server time` : "",
    p.screenshot?.date ? `squad screenshot ${p.screenshot.date}` : "",
  ].filter(Boolean);
  const known = fields.length > 0;
  return {
    color: p.member ? (r?.bledOut ? COLORS.bledOut : COLORS.ours) : COLORS.theirs,
    author: { name: sideLabel(p) },
    title: p.name,
    description: [head, known ? "" : "Nothing known yet: no tracker values, squad screenshots or reports."].filter(Boolean).join("\n") || undefined,
    fields: fields.slice(0, 25),
    footer: sources.length ? { text: sources.join(" · ") } : undefined,
  } as APIEmbed;
}

/**
 * The faction bonus of a squad, worked out from its heroes' factions by the sheet (3 of one faction 10%, 4 15%,
 * 5 20%), with the Might it adds when a report showed it: "20% · 5 Warlock · +2.1M Might". With a hero's faction
 * unknown the bonus may be higher. Without heroes: the percentage the report wrote, if any.
 */
export function factionBonusText(s: z.infer<typeof squad>): string | undefined {
  const might = s.lineupBonus ? ` · +${short(s.lineupBonus)} Might` : "";
  if (s.factionPercent === undefined || !s.factionMix) return s.factionBonus ? `${s.factionBonus}${might}` : undefined;
  const pct = `${s.factionPercent}%${s.factionKnown === false && (s.factionSame ?? 0) < 5 ? " or more" : ""}`;
  return `${pct} · ${s.factionMix}${might}`;
}

/** One squad seen in a report: its strength and the heroes' level, stars, gear and skills. */
function squadEmbed(p: CardPlayer, s: z.infer<typeof squad>): APIEmbed {
  const rows = s.heroes.map((h) => [
    cut(h.hero, 10),
    h.level !== undefined ? String(h.level) : "-",
    h.stars !== undefined ? String(h.stars) : "-",
    gearText(h.gear, h.gearQuality),
    (h.skills ?? "-").split("/").join(" "),
  ]);
  const fields = [
    ...field("Faction bonus", factionBonusText(s), false),
    ...field("Lineup", val(s.lineup)),
    ...field("Raven", val(s.raven)),
    ...field("Tech", val(s.tech)),
    ...field("Curio", val(s.curio)),
    ...field("Soldier", val(s.soldier)),
    ...field("Hall of Honor", val(s.hallOfHonor)),
    ...field("Gear", val(s.gearPower)),
    ...field("Skills", val(s.skillPower)),
    ...field("Troop tier", s.troopTier),
  ];
  return {
    color: p.member ? COLORS.ours : COLORS.theirs,
    title: `${s.n ? `Squad ${s.n}` : "Squad (number not shown)"}${s.power !== undefined ? ` · ${short(s.power)} battle power` : ""}`,
    description: rows.length
      ? `${table(["Hero", "Lv", "★", "Gear", "Skills"], rows, ["l", "r", "r", "l", "l"])}\n-# Gear and skill levels per slot; + = red gear`
      : undefined,
    fields: fields.slice(0, 25),
    footer: { text: [s.seen ? `Seen ${s.seen}` : "", s.result ?? ""].filter(Boolean).join(" · ") || "Battle report" },
  } as APIEmbed;
}

/** The member's own squad screenshot: each squad's Might and heroes. */
function screenshotEmbed(p: CardPlayer): APIEmbed | undefined {
  const s = p.screenshot;
  if (!s?.squads.length) return undefined;
  const lines = s.squads.map((q) => {
    const heroes = q.heroes.map((h) => `${h.hero} ${h.level ?? "?"}/${h.stars ?? "?"}★`).join(", ");
    return `**${q.squad}** · ${short(q.might)}\n${heroes || "-"}`;
  });
  return {
    color: COLORS.ours,
    title: `Squads from the screenshot${s.total !== undefined ? ` · ${short(s.total)} in all` : ""}`,
    description: cut(lines.join("\n"), 4096),
    footer: { text: `Screenshot of ${s.date ?? "?"} · hero level/stars` },
  };
}

/** What a setup is ranked by, and its number: soldiers lost (fewer is better), damage or power of one kind. */
function rosterScore(r: CardRosterRow): { kind: string; n: number | undefined; lower: boolean } {
  if (/bait|fewest/i.test(r.setup)) return { kind: "losses", n: r.losses, lower: true };
  if (r.group === "Demon King" || /damage/i.test(r.setup) || /most damage/i.test(r.note ?? "")) return { kind: "damage", n: r.damage, lower: false };
  return { kind: `power ${r.powerFrom ?? ""}`, n: r.power, lower: false };
}

/**
 * The one setup of a purpose the card shows: the best among the rows ranked the same way as the first (the
 * sheet puts the main criterion first, so a bait squad never outranks the strongest lineup).
 */
function bestOfPurpose(rows: readonly CardRosterRow[]): CardRosterRow | undefined {
  const kind = rows[0] && rosterScore(rows[0]).kind;
  return rows
    .filter((r) => rosterScore(r).kind === kind)
    .reduce<CardRosterRow | undefined>((best, r) => {
      const a = rosterScore(r), b = best && rosterScore(best);
      if (!b || b.n === undefined) return r;
      if (a.n === undefined) return best;
      return (a.lower ? a.n < b.n : a.n > b.n) ? r : best;
    }, undefined);
}

/** What a setup is ranked by: damage, soldiers lost, or power ("-" when no report showed it). */
function rosterValue(r: CardRosterRow): string {
  if (/bait|fewest/i.test(r.setup)) return r.losses !== undefined ? `${r.losses.toLocaleString("en-US")} lost` : "-";
  if (r.group === "Demon King" || /damage/i.test(r.setup) || /most damage/i.test(r.note ?? "")) return r.damage !== undefined ? `${short(r.damage)} damage` : "-";
  if (r.power === undefined) return "-";
  return /might/i.test(r.powerFrom ?? "") ? `${short(r.power)} Might` : short(r.power);
}

/** "Annie 140 9*, Bruno 120" -> one hero per line, "Annie · Lv 140 · 9★". */
function heroLines(text: string | undefined): string {
  if (!text) return "-# heroes not seen";
  return text
    .split(", ")
    .map((h) => {
      const m = /^(.*?)(?: (\d+))?(?: (\d+)\*)?$/.exec(h.trim());
      if (!m) return h;
      return [m[1], m[2] ? `Lv ${m[2]}` : "", m[3] ? `${m[3]}★` : ""].filter(Boolean).join(" · ");
    })
    .join("\n");
}

/** "Annie 140 9*, Bruno 120" -> "Annie, Bruno". */
function heroNames(text: string | undefined): string {
  return text ? text.split(", ").map((h) => h.replace(/(?: \d+)?(?: \d+\*)?$/, "")).join(", ") : "heroes not seen";
}

/** An empty inline field: after every second one it keeps a grid of two columns (Discord puts three in a row). */
const SPACER: APIEmbedField = { name: "​", value: "​", inline: true };
function grid(cells: readonly APIEmbedField[], columns = 2): APIEmbedField[] {
  const out: APIEmbedField[] = [];
  cells.forEach((c, i) => {
    out.push({ ...c, inline: true });
    if (columns === 2 && i % 2 === 1 && i < cells.length - 1) out.push(SPACER);
  });
  if (columns === 2 && cells.length % 2 === 1 && cells.length > 1) out.push(SPACER);
  return out;
}

const groupOf = (rows: readonly CardRosterRow[], group: string) => rows.filter((r) => r.group === group);

/**
 * The everyday squads of the player (Squad Roster of the vault) in a grid: one cell per usual squad with its
 * heroes, then the latest upgrades as shoutouts, then per squad what it had before.
 */
export function rosterEmbed(p: CardPlayer): APIEmbed | undefined {
  const rows = p.intel?.roster ?? [];
  if (!rows.length) return undefined;
  const usual = groupOf(rows, "Usual squads").map((r) => ({
    name: `${r.setup} · ${rosterValue(r)}`,
    value: cut(`${heroLines(r.heroes)}\n-# ${[r.bonus ? `${r.bonus} bonus` : "", r.seen ? `seen ${dayMonth(r.seen)}` : ""].filter(Boolean).join(" · ") || "​"}`, 1024),
  }));
  const ups = groupOf(rows, "Recent upgrades").map(
    (r) => `↑ **${r.setup}** · ${(r.note ?? "upgraded").replace(/ -> /g, " → ")}${r.seen ? ` · ${dayMonth(r.seen)}` : ""}`,
  );
  const before = new Map<string, string[]>();
  for (const r of groupOf(rows, "Older variations")) {
    const squad = r.setup.replace(/, earlier \d+$/, "");
    const lines = before.get(squad) ?? [];
    lines.push(`**${rosterValue(r)}** ${r.note || heroNames(r.heroes)}${r.seen ? `\n-# last seen ${dayMonth(r.seen)}` : ""}`);
    before.set(squad, lines);
  }
  const fields = [
    ...grid(usual),
    ...field("Recent upgrades", ups.join("\n"), false),
    ...grid([...before].map(([squad, lines]) => ({ name: `${squad} before`, value: cut(lines.join("\n"), 1024) })), 3),
  ];
  return {
    color: p.member ? COLORS.ours : COLORS.theirs,
    title: "Squads",
    description: "-# The four squads fielded most outside events, no hero in two of them. Most used first.",
    fields: fields.slice(0, 25),
  };
}

/** Purposes of the Top Setups tab the card leaves out: an Undead Siege needs no squads of its own there. */
const SETUPS_NOT_ON_CARD = new Set(["Undead Siege"]);

/** Rows grouped by `keyOf`, in the order they come. */
function groupBy<T>(rows: readonly T[], keyOf: (r: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of rows) out.set(keyOf(r), [...(out.get(keyOf(r)) ?? []), r]);
  return out;
}

/**
 * The lineups that did best per purpose (Top Setups of the vault), kept apart from the everyday squads: a grid
 * with one cell per purpose and the one lineup that did best there (bestOfPurpose). The Demon King Blight gets
 * one per form; forms where the same heroes did best share a cell.
 */
export function setupsEmbed(p: CardPlayer): APIEmbed | undefined {
  const rows = (p.intel?.setups ?? []).filter((r) => !SETUPS_NOT_ON_CARD.has(r.group));
  if (!rows.length) return undefined;
  const label = (r: CardRosterRow) => r.setup.replace(/ \d+$/, "");
  // "Fewest losses" and "Most damage" only repeat the value: the note says where instead (or nothing)
  const what = (r: CardRosterRow) =>
    /^(fewest losses|most damage)$/i.test(label(r)) ? (r.note ?? "").replace(/^\w/, (c) => c.toLowerCase()) : label(r);
  const cells: APIEmbedField[] = [];
  for (const [name, list] of groupBy(rows, (r) => r.group)) {
    const best = (name === "Demon King" ? [...groupBy(list, label).values()] : [list])
      .map(bestOfPurpose)
      .filter((r): r is CardRosterRow => !!r);
    // the same heroes best against several forms: one cell that lists each form
    for (const same of groupBy(best, (r) => r.heroes || `unseen ${label(r)}`).values()) {
      const lines = same.map((r) => `**${rosterValue(r)}** ${what(r)}`.trim()).join("\n");
      cells.push({ name, value: cut(`${lines}\n${heroLines(same[0]!.heroes)}`, 1024) });
    }
  }
  if (!cells.length) return undefined;
  return {
    color: p.member ? COLORS.ours : COLORS.theirs,
    title: "Top setups",
    description: "-# The lineup that did best for each purpose or event, compared only with lineups of the same kind.",
    fields: grid(cells, 3).slice(0, 25),
  };
}

/** All embeds of a card, within Discord's limits (10 embeds, 6000 characters in one message). */
export function cardEmbeds(answer: CardAnswer): APIEmbed[] {
  const p = answer.player;
  if (!p) return [];
  const list = [profileEmbed(p, answer.matches)];
  const roster = rosterEmbed(p);
  if (roster) list.push(roster);
  const setups = setupsEmbed(p);
  if (setups) list.push(setups);
  const shot = screenshotEmbed(p);
  if (shot) list.push(shot);
  for (const s of p.intel?.squads.slice(0, 4) ?? []) list.push(squadEmbed(p, s));
  const out: APIEmbed[] = [];
  let size = 0;
  for (const e of list) {
    const n = embedText(e);
    if (out.length && (size + n > 5800 || out.length >= 10)) continue; // a later, smaller one may still fit
    out.push(e);
    size += n;
  }
  return out;
}

/** The characters Discord counts against its 6000 per message: title, description, fields, footer, author. */
export function embedText(e: APIEmbed): number {
  const fields = (e.fields ?? []).reduce((a, f) => a + f.name.length + f.value.length, 0);
  return (e.title ?? "").length + (e.description ?? "").length + fields + (e.footer?.text ?? "").length + (e.author?.name ?? "").length;
}
