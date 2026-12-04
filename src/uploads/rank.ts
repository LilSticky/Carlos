import type { IntelRank, Sheet, UploadRank } from "../sheet/sheet.js";
import { UPLOAD_RANKS_MAX } from "../sheet/sheet.js";
import type { RankStore, RankWait } from "../storage/rank-store.js";

/** An upload not read within this many days gets no rank: the officers did not get to it. */
export const RANK_WAIT_DAYS = 3;

/** A server emoji: its name and ID. */
export interface ServerEmoji {
  readonly name: string;
  readonly id: string;
}

/**
 * The custom emojis on the server: one per rarity, named after it (`r`, `SR`, `rank_ssr`: a word of the name is
 * the rarity), and six star emojis (any name with a word starting with "star"). Discord lets Carlos react with each
 * emoji only once, so the stars are six copies of the same picture.
 */

/** Until the custom emojis exist: a coloured square for the rarity, a keycap for the number of stars. */
const TIER_FALLBACK: Record<IntelRank["tier"], string> = { N: "⬜", R: "🟩", SR: "🟦", SSR: "🟪", UR: "🟨" };
const STAR_FALLBACK = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣"];

const words = (name: string) => name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** The rarity emoji's ID, if the server has one. */
export function tierEmoji(tier: IntelRank["tier"], emojis: readonly ServerEmoji[]): string | undefined {
  return emojis.find((e) => words(e.name).includes(tier.toLowerCase()))?.id;
}

const starNumber = (name: string) => Number(/[0-9]+/.exec(name)?.[0] ?? 0);

/** The IDs of the star emojis, by the number in their name (star1, star_2 ... star10). */
export function starEmojis(emojis: readonly ServerEmoji[]): string[] {
  return emojis
    .filter((e) => words(e.name).some((w) => w.startsWith("star")))
    .sort((a, b) => starNumber(a.name) - starNumber(b.name) || a.name.localeCompare(b.name))
    .map((e) => e.id);
}

/**
 * The reactions for a rank, in order: the rarity, then one star emoji per star (SSR 4★ = SSR and four stars).
 * Each falls back while its custom emoji is missing: a coloured square for the rarity; a single keycap with the
 * number when the server has fewer star emojis than the rank has stars.
 */
export function rankReactions(rank: IntelRank, emojis: readonly ServerEmoji[]): string[] {
  const tier = tierEmoji(rank.tier, emojis) ?? TIER_FALLBACK[rank.tier];
  const stars = starEmojis(emojis);
  return stars.length >= rank.stars ? [tier, ...stars.slice(0, rank.stars)] : [tier, STAR_FALLBACK[rank.stars - 1]!];
}

export interface RankDeps {
  readonly sheet: Pick<Sheet, "uploadRanks">;
  readonly store: RankStore;
  /** Puts the reaction on the post; false when the post is gone (deleted). */
  readonly react: (wait: RankWait, rank: IntelRank) => Promise<boolean>;
  readonly now: () => Date;
}

/**
 * Asks the sheet about every upload still waiting and reacts on the read ones with their rank. An upload that
 * earned less than the first rank, is gone from the inbox or waited longer than RANK_WAIT_DAYS is let go.
 * Returns how many got a rank.
 */
export async function showRanks(d: RankDeps): Promise<number> {
  const oldest = d.now().getTime() - RANK_WAIT_DAYS * 86_400_000;
  const waits: RankWait[] = [];
  for (const w of d.store.waiting()) {
    if (w.sentAt.getTime() < oldest) d.store.remove(w.uploadId);
    else waits.push(w);
  }
  const byId = new Map<string, UploadRank>();
  for (let i = 0; i < waits.length; i += UPLOAD_RANKS_MAX) {
    const batch = waits.slice(i, i + UPLOAD_RANKS_MAX);
    for (const u of await d.sheet.uploadRanks(batch.map((w) => w.uploadId))) byId.set(u.uploadId, u);
  }
  // one post can carry several uploads (Carlos groups LAP Recorder's): it gets one reaction, the best rank of them,
  // once none of them is still waiting
  const byPost = new Map<string, RankWait[]>();
  for (const w of waits) byPost.set(w.messageId, [...(byPost.get(w.messageId) ?? []), w]);
  let shown = 0;
  for (const post of byPost.values()) {
    const ranks = post.map((w) => byId.get(w.uploadId));
    if (ranks.some((u) => !u || u.status === "waiting")) continue;
    const best = bestRank(ranks.flatMap((u) => (u?.status === "done" && u.rank ? [u.rank] : [])));
    if (best && (await d.react(post[0]!, best))) shown++;
    for (const w of post) d.store.remove(w.uploadId);
  }
  return shown;
}

const TIERS: readonly IntelRank["tier"][] = ["N", "R", "SR", "SSR", "UR"];

/** The highest of these ranks (rarity first, then stars), or undefined for none. */
export function bestRank(ranks: readonly IntelRank[]): IntelRank | undefined {
  const score = (r: IntelRank) => TIERS.indexOf(r.tier) * 10 + r.stars;
  return ranks.reduce<IntelRank | undefined>((best, r) => (!best || score(r) > score(best) ? r : best), undefined);
}
