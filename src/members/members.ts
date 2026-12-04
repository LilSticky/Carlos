import type { Sheet } from "../sheet/sheet.js";

/** Lower case, without accents and spaces: how a typed name is compared with the member list. */
export function fold(text: string): string {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").replace(/\s+/g, "").toLowerCase();
}

/** The member a typed name means: an exact match ignoring case, accents and spaces, else undefined. */
export function findMember(names: readonly string[], typed: string): string | undefined {
  const key = fold(typed);
  return key ? names.find((n) => fold(n) === key) : undefined;
}

/**
 * The member a name typed into /iam or /lead link means: an exact match as in findMember, else the one member whose
 * name starts with what was typed when at most 3 letters are left off (a member who sends "Muffinma" before picking
 * the suggestion). Two such names, or a shorter text, stay unknown, so nobody is linked to the wrong player.
 */
export function findTypedMember(names: readonly string[], typed: string): string | undefined {
  const exact = findMember(names, typed);
  if (exact) return exact;
  const key = fold(typed);
  if (key.length < 4) return undefined;
  const near = names.filter((n) => {
    const f = fold(n);
    return f.startsWith(key) && f.length - key.length <= 3;
  });
  return near.length === 1 ? near[0] : undefined;
}

/** Up to `limit` names for autocomplete: names that start with the text first, then names that contain it. */
export function suggestMembers(names: readonly string[], typed: string, limit = 25): string[] {
  const key = fold(typed);
  if (!key) return names.slice(0, limit);
  const starts = names.filter((n) => fold(n).startsWith(key));
  const contains = names.filter((n) => !fold(n).startsWith(key) && fold(n).includes(key));
  return [...starts, ...contains].slice(0, limit);
}

/**
 * The member list, kept for a few minutes: Discord wants autocomplete answers within 3 seconds, and the
 * sheet takes about as long. `fresh` always asks the sheet.
 */
export class MemberList {
  private cached: { names: string[]; at: number } | undefined;

  constructor(
    private readonly sheet: Pick<Sheet, "members">,
    private readonly now: () => number,
    private readonly maxAgeMs = 5 * 60_000,
  ) {}

  async names(): Promise<string[]> {
    if (this.cached && this.now() - this.cached.at < this.maxAgeMs) return this.cached.names;
    return this.fresh();
  }

  async fresh(): Promise<string[]> {
    const names = await this.sheet.members();
    this.cached = { names, at: this.now() };
    return names;
  }

  /** The cached names, or [] when none are cached yet (for autocomplete that must not wait). */
  peek(): string[] {
    return this.cached?.names ?? [];
  }
}

/** A name folded for comparing with a Discord name: also without dots, dashes, emoji and other signs. */
function bare(text: string): string {
  return fold(text).replace(/[^\p{L}\p{N}]/gu, "");
}

/**
 * The members a Discord account may be, for /iam without a name: its server nickname, display name and username
 * against the member list. A name equal to one of them comes first, then names where one holds the other (at least 3
 * letters), closest length first. At most `limit`; none when nothing is near enough.
 */
export function guessMembers(names: readonly string[], discordNames: readonly (string | null | undefined)[], limit = 5): string[] {
  const keys = [...new Set(discordNames.map((d) => bare(d ?? "")).filter((k) => k.length >= 3))];
  const scored: { name: string; score: number }[] = [];
  for (const name of names) {
    const k = bare(name);
    if (k.length < 3) continue;
    let best = -1;
    for (const d of keys) {
      if (k === d) best = Math.max(best, 1000);
      else if (k.includes(d) || d.includes(k)) best = Math.max(best, 500 - Math.abs(k.length - d.length));
    }
    if (best >= 0) scored.push({ name, score: best });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.name);
}
