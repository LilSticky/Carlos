import type { OverlayUpload, Sheet } from "../sheet/sheet.js";
import type { OverlayStore } from "../storage/overlay-store.js";
import type { RankStore } from "../storage/rank-store.js";

/** Posts per round, so a long queue of overlay uploads goes out over a few rounds instead of all at once. */
export const OVERLAY_POSTS_PER_ROUND = 5;
/** Pictures per post: Discord's limit of attachments per message. */
export const OVERLAY_POST_PICTURES = 10;
/**
 * A member's last post that is not full waits until no new upload of theirs came for this long, so the overlay's
 * small batches of one burst (it sends after 10 seconds) end up in one post instead of one notification each.
 */
export const OVERLAY_QUIET_MS = 90_000;
/** Posted IDs are kept this long; the sheet lists overlay uploads of the last two days only. */
const KEEP_MS = 4 * 86_400_000;

export interface OverlayPostDeps {
  readonly sheet: Pick<Sheet, "overlayUploads" | "overlayPicture">;
  readonly store: OverlayStore;
  /** The rank reaction then goes on Carlos's post, as on a member's own post. */
  readonly ranks?: RankStore;
  /** The member's Discord account, if linked (/iam). */
  readonly discordOf: (member: string) => string | undefined;
  /** Posts the text with the pictures in the upload channel; returns the post's channel and message ID. */
  readonly post: (text: string, pictures: readonly Uint8Array[]) => Promise<{ channelId: string; messageId: string }>;
  readonly now: () => Date;
}

/**
 * The line above the pictures: who sent how many, with the overlay or on the website. A linked member is named, never
 * pinged.
 */
export function overlayPostText(
  member: string,
  pictures: number,
  discordId: string | undefined,
  via: OverlayUpload["via"] = "overlay",
): string {
  const who = discordId ? `<@${discordId}>` : `**${member}**`;
  const what = pictures === 1 ? "a screenshot" : `${pictures} screenshots`;
  return `📷 ${who} sent ${what} ${via === "web" ? "on the website" : "with the overlay"}.`;
}

/** The pictures of a group of uploads. */
const pictures = (group: readonly OverlayUpload[]) => group.reduce((n, u) => n + u.count, 0);

/**
 * The posts for these uploads (oldest first): each member's uploads packed in order into groups of at most
 * OVERLAY_POST_PICTURES pictures; an upload is never split. A member's last group goes out only when it is full or
 * their newest upload is OVERLAY_QUIET_MS old; until then it waits for more. Oldest post first.
 */
export function overlayGroups(uploads: readonly OverlayUpload[], now: Date): OverlayUpload[][] {
  const byMember = new Map<string, OverlayUpload[]>();
  // per member and way: a post says how its pictures were sent
  for (const u of uploads) {
    const key = `${u.via}
${u.member}`;
    byMember.set(key, [...(byMember.get(key) ?? []), u]);
  }
  const ready: OverlayUpload[][] = [];
  for (const list of byMember.values()) {
    const groups: OverlayUpload[][] = [];
    for (const u of list) {
      const last = groups.at(-1);
      if (last && pictures(last) + u.count <= OVERLAY_POST_PICTURES) last.push(u);
      else groups.push([u]);
    }
    const last = groups.at(-1)!;
    const quiet = now.getTime() - list.at(-1)!.at.getTime() >= OVERLAY_QUIET_MS;
    ready.push(...(quiet || pictures(last) >= OVERLAY_POST_PICTURES ? groups : groups.slice(0, -1)));
  }
  return ready.sort((a, b) => a[0]!.at.getTime() - b[0]!.at.getTime());
}

/**
 * One round: the overlay uploads the sheet lists since Carlos started watching that Carlos has not posted yet go
 * into the upload channel with their pictures, grouped per member (overlayGroups), at most OVERLAY_POSTS_PER_ROUND
 * posts. Every upload of a post waits for its rank on that post. Returns how many posts went out. A failure ends
 * the round; that group is tried again next round.
 */
export async function postOverlayUploads(d: OverlayPostDeps): Promise<number> {
  const now = d.now();
  d.store.prune(new Date(now.getTime() - KEEP_MS));
  const todo = (await d.sheet.overlayUploads(d.store.since(now))).filter((u) => !d.store.posted(u.uploadId));
  let posted = 0;
  for (const group of overlayGroups(todo, now).slice(0, OVERLAY_POSTS_PER_ROUND)) {
    const jpegs: Uint8Array[] = [];
    for (const u of group) for (let i = 0; i < u.count; i++) jpegs.push(await d.sheet.overlayPicture(u.uploadId, i));
    const { member, via } = group[0]!;
    const at = await d.post(overlayPostText(member, jpegs.length, d.discordOf(member), via), jpegs);
    for (const u of group) {
      d.store.add(u.uploadId, at.messageId, d.now());
      d.ranks?.add({ uploadId: u.uploadId, channelId: at.channelId, messageId: at.messageId, sentAt: d.now() });
    }
    posted++;
  }
  return posted;
}
