import { z } from "zod";

/**
 * Farms: players without an alliance tag whose scout reports showed a lot of grain, timber and herb. Alliance
 * Members keeps the list (Farms tab, BotActions.js): `farms` lists them, `hit` puts one on cooldown (its Sanctuary
 * needs time to recover, or the player relocates), `retrace` asks the tracker where a farm went. Carlos only
 * formats what the sheet answers.
 */
export interface Farm {
  /** The sheet's key for the farm ("330|luzia1"). */
  readonly key: string;
  readonly player: string;
  readonly kingdom: string;
  /** Where the farm is, as far as known ("X:749 Y:920"). */
  readonly location: string;
  /** Where that comes from: "scout 2026-11-19 19:03" or "tracker 2026-11-24 18:00" (server time). */
  readonly seen: string;
  /** Ready, Cooldown, Gone or Tagged. */
  readonly status: string;
  readonly grain: number | null;
  readonly timber: number | null;
  readonly herb: number | null;
  readonly total: number;
  /** The highest battle power seen for the player in any report. */
  readonly power: number | null;
  readonly hits: number;
  /** Who hit it last. */
  readonly by: string;
  /** While on cooldown: when it is ready again, server time ("2026-11-25 04:00"). */
  readonly readyAt: string | null;
  /** Gone or tagged: what the tracker said ("[ABC]"). */
  readonly note: string;
  /** While reserved: the member holding it, and until when, server time ("2026-11-25 04:15"). */
  readonly reservedBy: string;
  readonly reservedUntil: string | null;
}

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

export interface FarmList {
  readonly farms: readonly Farm[];
  readonly cooldownHours: number;
  /** How long a picked farm is held for its member. */
  readonly reserveMinutes: number;
}

/** The answer of `farms`, or undefined when Carlos cannot read it. */
export function readFarmList(raw: unknown): FarmList | undefined {
  const parsed = z
    .object({ farms: z.array(farm), cooldownHours: z.number(), reserveMinutes: z.number().default(15) })
    .safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

/** The answer of `hit` (the farm, now on cooldown) and of `reserve` (the farm, now held). */
export function readHit(raw: unknown): Farm | undefined {
  const parsed = z.object({ farm }).safeParse(raw);
  return parsed.success ? parsed.data.farm : undefined;
}

export interface Retrace {
  readonly farm: Farm;
  readonly outcome: "moved" | "same" | "tagged" | "gone";
  readonly text: string;
}

/** The answer of `retrace`. */
export function readRetrace(raw: unknown): Retrace | undefined {
  const parsed = z.object({ farm, outcome: z.enum(["moved", "same", "tagged", "gone"]), text: z.string() }).safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

/** The three lists and menus: the ready farms with the most of one resource. */
export const RESOURCES = ["grain", "timber", "herb"] as const;
export type Resource = (typeof RESOURCES)[number];

/** Farms per resource in the text; the menus offer more. */
export const TOP_EACH = 4;
/** Names listed for reserved and for cooldown farms; the rest only counted. */
const NAMES_SHOWN = 5;
/** Discord allows 25 options in a select menu. */
export const MENU_MAX = 25;

/** 144000000 -> "144M", 8300000 -> "8.3M", 14900 -> "15K". */
export function short(n: number): string {
  const unit = (v: number, s: string) => `${v >= 100 ? Math.round(v) : Math.round(v * 10) / 10}${s}`;
  if (n >= 1e9) return unit(n / 1e9, "B");
  if (n >= 1e6) return unit(n / 1e6, "M");
  if (n >= 1e3) return `${Math.round(n / 1e3)}K`;
  return String(n);
}

/** "grain 144M · timber 102M · herb 114M": each resource the report showed, never a total. */
function resources(f: Farm): string {
  return RESOURCES.filter((r) => f[r] !== null)
    .map((r) => `${r} ${short(f[r] as number)}`)
    .join(" · ");
}

function place(f: Farm): string {
  return [f.kingdom ? `#${f.kingdom}` : "", f.location].filter(Boolean).join(" ") || "unknown";
}

/** The ready farms that showed this resource, the most first. */
function richest(list: FarmList, resource: Resource): Farm[] {
  const seen = new Set<string>();
  return list.farms
    .filter((f) => {
      if (f.status !== "Ready" || !(f[resource] ?? 0) || seen.has(f.key)) return false;
      seen.add(f.key);
      return true;
    })
    .sort((a, b) => (b[resource] ?? 0) - (a[resource] ?? 0));
}

/** One line of a list: number, name, the three resources, power, then where and since when. */
function farmLine(f: Farm, i: number): string {
  const power = f.power ? ` · power ${short(f.power)}` : "";
  const res = resources(f);
  return `${i + 1}. **${f.player}**${res ? ` ${res}` : ""}${power}\n   ${place(f)} · ${f.seen}`;
}

/** "Luzia1 by Ali until 04:15, kharap ... and 3 more". */
function names(farms: readonly Farm[], line: (f: Farm) => string): string {
  const more = farms.length > NAMES_SHOWN ? ` and ${farms.length - NAMES_SHOWN} more` : "";
  return farms.slice(0, NAMES_SHOWN).map(line).join(", ") + more;
}

/** "2026-11-25 04:15" -> "04:15": the day is clear for a hold of minutes or a cooldown of hours. */
function clock(at: string | null): string {
  return at ? (at.split(" ")[1] ?? at) : "?";
}

/**
 * Discord text of the list: per resource the ready farms with the most of it, then who holds a farm and which
 * rest on cooldown; gone and tagged ones only counted.
 */
export function farmsText(list: FarmList, top = TOP_EACH): string {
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
    if (best.length) parts.push(`\n**Most ${r}**\n${best.map(farmLine).join("\n")}`);
  }
  if (held.length) parts.push(`\n**Reserved**: ${names(held, (f) => `${f.player} by ${f.reservedBy} until ${clock(f.reservedUntil)}`)}`);
  if (cooling.length) {
    parts.push(`${held.length ? "" : "\n"}**On cooldown**: ${names(cooling, (f) => `${f.player} until ${clock(f.readyAt)}${f.by ? ` (${f.by})` : ""}`)}`);
  }
  if (ready.length) {
    parts.push(
      `\nPick the farm you attack in a menu below: it is reserved for you for ${list.reserveMinutes} minutes. ` +
        "Press **Hit** when you attack: then it goes on cooldown.",
    );
  }
  return parts.join("\n");
}

/** The options of one menu: the ready farms with the most of `resource`, each key once (Discord refuses repeats). */
export function farmOptions(list: FarmList, resource: Resource): { label: string; value: string; description: string }[] {
  return richest(list, resource)
    .slice(0, MENU_MAX)
    .map((f) => ({
      label: `${f.player} · ${resource} ${short(f[resource] ?? 0)}`.slice(0, 100),
      value: f.key.slice(0, 100),
      description: `${resources(f)} · ${place(f)}`.slice(0, 100),
    }));
}

/** The message about one farm after a pick, a hit or a retrace: where to go, and the state. */
export function farmCard(f: Farm, headline: string): string {
  const res = resources(f);
  const lines = [headline, `**${f.player}** at **${place(f)}** (${f.seen})`];
  if (res || f.power) lines.push(`${res}${f.power ? `${res ? " · " : ""}power ${short(f.power)}` : ""}`);
  if (f.status === "Reserved") {
    lines.push(`Reserved for ${f.reservedBy} until ${f.reservedUntil ?? "?"} server time. Press **Hit** when you attack.`);
  } else if (f.status === "Cooldown") {
    lines.push(`On cooldown until ${f.readyAt ?? "?"} server time${f.by ? `, hit by ${f.by}` : ""}.`);
  } else if (f.status !== "Ready") lines.push(`Marked ${f.status}${f.note ? ` ${f.note}` : ""}.`);
  if (f.status !== "Tagged") lines.push("Not there? Press **Gone? Retrace**: the tracker finds where it went.");
  return lines.join("\n");
}

