import type { RecorderUpload, Sheet } from "../sheet/sheet.js";
import type { RecorderStore } from "../storage/recorder-store.js";
import type { RankStore } from "../storage/rank-store.js";

/** Posts per round, so a long queue of recorder uploads goes out over a few rounds instead of all at once. */
export const RECORDER_POSTS_PER_ROUND = 5;
/** Pictures per post: Discord's limit of attachments per message. */
export const RECORDER_POST_PICTURES = 10;
/**
 * A member's last post that is not full waits until no new upload of theirs came for this long, so LAP Recorder's
 * small batches of one burst (it sends after 10 seconds) end up in one post instead of one notification each.
 */
export const RECORDER_QUIET_MS = 90_000;
/** Posted IDs are kept this long; the sheet lists recorder uploads of the last two days only. */
const KEEP_MS = 4 * 86_400_000;

export interface RecorderPostDeps {
  readonly sheet: Pick<Sheet, "recorderUploads" | "recorderPicture">;
  readonly store: RecorderStore;
  /** The rank reaction then goes on Carlos's post, as on a member's own post. */
  readonly ranks?: RankStore;
  /** The member's Discord account, if linked (/iam). */
  readonly discordOf: (member: string) => string | undefined;
  /**
   * Posts the text with the pictures in the upload channel; returns the post's channel and message ID. `users` are the
   * Discord accounts the text mentions: shown as names, never pinged.
   */
  readonly post: (
    text: string,
    pictures: readonly Uint8Array[],
    users: readonly string[],
  ) => Promise<{ channelId: string; messageId: string }>;
  readonly now: () => Date;
}

/**
 * The line above the pictures: who sent how many, with LAP Recorder or on the website. The member's name always
 * stands in bold, as Discord shows a mention it cannot resolve as "@unknown-user"; a linked account follows it as a
 * mention, never pinged.
 */
export function recorderPostText(
  member: string,
  pictures: number,
  discordId: string | undefined,
  via: RecorderUpload["via"] = "recorder",
): string {
  const who = discordId ? `**${member}** (<@${discordId}>)` : `**${member}**`;
  const what = pictures === 1 ? "a screenshot" : `${pictures} screenshots`;
  return `📷 ${who} sent ${what} ${via === "web" ? "on the website" : "with LAP Recorder"}.`;
}

/** The pictures of a group of uploads. */
const pictures = (group: readonly RecorderUpload[]) => group.reduce((n, u) => n + u.count, 0);

/**
 * The posts for these uploads (oldest first): each member's uploads packed in order into groups of at most
 * RECORDER_POST_PICTURES pictures; an upload is never split. A member's last group goes out only when it is full or
 * their newest upload is RECORDER_QUIET_MS old; until then it waits for more. Oldest post first.
 */
export function recorderGroups(uploads: readonly RecorderUpload[], now: Date): RecorderUpload[][] {
  const byMember = new Map<string, RecorderUpload[]>();
  // per member and way: a post says how its pictures were sent
  for (const u of uploads) {
    const key = `${u.via}
${u.member}`;
    byMember.set(key, [...(byMember.get(key) ?? []), u]);
  }
  const ready: RecorderUpload[][] = [];
  for (const list of byMember.values()) {
    const groups: RecorderUpload[][] = [];
    for (const u of list) {
      const last = groups.at(-1);
      if (last && pictures(last) + u.count <= RECORDER_POST_PICTURES) last.push(u);
      else groups.push([u]);
    }
    const last = groups.at(-1)!;
    const quiet = now.getTime() - list.at(-1)!.at.getTime() >= RECORDER_QUIET_MS;
    ready.push(...(quiet || pictures(last) >= RECORDER_POST_PICTURES ? groups : groups.slice(0, -1)));
  }
  return ready.sort((a, b) => a[0]!.at.getTime() - b[0]!.at.getTime());
}

/**
 * One round: LAP Recorder uploads the sheet lists since Carlos started watching that Carlos has not posted yet go
 * into the upload channel with their pictures, grouped per member (recorderGroups), at most RECORDER_POSTS_PER_ROUND
 * posts. Every upload of a post waits for its rank on that post. Returns how many posts went out. A failure ends
 * the round; that group is tried again next round.
 */
export async function postRecorderUploads(d: RecorderPostDeps): Promise<number> {
  const now = d.now();
  d.store.prune(new Date(now.getTime() - KEEP_MS));
  const todo = (await d.sheet.recorderUploads(d.store.since(now))).filter((u) => !d.store.posted(u.uploadId));
  let posted = 0;
  for (const group of recorderGroups(todo, now).slice(0, RECORDER_POSTS_PER_ROUND)) {
    const jpegs: Uint8Array[] = [];
    for (const u of group) for (let i = 0; i < u.count; i++) jpegs.push(await d.sheet.recorderPicture(u.uploadId, i));
    const { member, via } = group[0]!;
    const discordId = d.discordOf(member);
    const at = await d.post(recorderPostText(member, jpegs.length, discordId, via), jpegs, discordId ? [discordId] : []);
    for (const u of group) {
      d.store.add(u.uploadId, at.messageId, d.now());
      d.ranks?.add({ uploadId: u.uploadId, channelId: at.channelId, messageId: at.messageId, sentAt: d.now() });
    }
    posted++;
  }
  return posted;
}
