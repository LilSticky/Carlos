import type { Sheet } from "../sheet/sheet.js";
import { SheetError } from "../sheet/sheet.js";
import { findMember } from "../members/members.js";

/** As many as the upload page takes at once; also Discord's limit per message. */
export const MAX_PICTURES = 10;
/** Bigger files are no screenshots. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

const PICTURE_TYPES = /^image\/(png|jpe?g|webp|gif|avif|tiff)$/i;
const PICTURE_NAMES = /\.(png|jpe?g|webp|gif|avif|tiff?)$/i;

export interface Attachment {
  readonly url: string;
  readonly name: string;
  readonly contentType: string | null;
  readonly size: number;
}

/** The attachments that are pictures Carlos can read, and how many others were left out. */
export function pickPictures(attachments: readonly Attachment[]): { pictures: Attachment[]; skipped: number } {
  const pictures = attachments.filter(
    (a) =>
      a.size > 0 &&
      a.size <= MAX_FILE_BYTES &&
      (a.contentType ? PICTURE_TYPES.test(a.contentType) : PICTURE_NAMES.test(a.name)),
  );
  return { pictures: pictures.slice(0, MAX_PICTURES), skipped: attachments.length - Math.min(pictures.length, MAX_PICTURES) };
}

export type UploadOutcome =
  | { readonly kind: "not-linked" }
  | { readonly kind: "not-a-member"; readonly member: string }
  | { readonly kind: "no-pictures" }
  | { readonly kind: "unreadable"; readonly index: number }
  | { readonly kind: "sent"; readonly member: string; readonly count: number; readonly skipped: number }
  | {
      readonly kind: "failed";
      readonly error: string;
      readonly setup: boolean;
      /** Pictures of this upload the sheet has taken so far, earlier tries included. */
      readonly sent: number;
      readonly count: number;
      /** Seconds until the sheet takes more, when it said so (its limit per hour). */
      readonly retryAfter?: number;
    };

/** For an upload that goes on after a break (the upload queue): where to start, and a note after each picture. */
export interface UploadResume {
  /** Pictures the sheet already took on an earlier try: they are not sent again. */
  readonly from?: number;
  readonly onSent?: (sent: number) => void;
}

export interface UploadDeps {
  readonly memberOf: (discordId: string) => string | undefined;
  readonly members: () => Promise<string[]>;
  readonly download: (attachment: Attachment) => Promise<Uint8Array>;
  readonly toJpeg: (bytes: Uint8Array) => Promise<Uint8Array>;
  /** When the screenshot was taken (device time), from the original file before it becomes a JPEG (taken.ts). */
  readonly takenAt?: (bytes: Uint8Array, name: string) => Promise<string | undefined>;
  readonly sheet: Pick<Sheet, "sendPicture">;
}

/**
 * One Discord message with screenshots becomes one upload in the Upload Inbox, as if the member had used the
 * upload page. Every picture is read before the first is sent, so a broken file never leaves a half upload.
 * Nothing is sent twice: a picture the sheet did not take ends this try, and `resume` lets a later try go on
 * with that picture under the same upload ID.
 */
export async function sendUpload(
  message: { readonly authorId: string; readonly messageId: string; readonly attachments: readonly Attachment[] },
  deps: UploadDeps,
  resume: UploadResume = {},
): Promise<UploadOutcome> {
  const linked = deps.memberOf(message.authorId);
  if (!linked) return { kind: "not-linked" };
  const { pictures, skipped } = pickPictures(message.attachments);
  if (!pictures.length) return { kind: "no-pictures" };

  let sent = Math.min(Math.max(0, Math.floor(resume.from ?? 0)), pictures.length);
  let member: string | undefined;
  try {
    member = findMember(await deps.members(), linked);
  } catch (e) {
    return failed(e, sent, pictures.length);
  }
  if (!member) return { kind: "not-a-member", member: linked };

  const jpegs: Uint8Array[] = [];
  const taken: (string | undefined)[] = [];
  for (const [index, picture] of pictures.entries()) {
    try {
      const bytes = await deps.download(picture);
      // the metadata goes with the conversion: read the capture time first; a failure only loses the time
      taken.push(await deps.takenAt?.(bytes, picture.name).catch(() => undefined));
      jpegs.push(await deps.toJpeg(bytes));
    } catch {
      return { kind: "unreadable", index };
    }
  }

  const uploadId = uploadIdOf(message.messageId);
  try {
    for (const [index, jpeg] of jpegs.entries()) {
      if (index < sent) continue;
      const at = taken[index];
      member = await deps.sheet.sendPicture({ member, uploadId, index, count: jpegs.length, jpeg, ...(at ? { taken: at } : {}) });
      sent++;
      resume.onSent?.(sent);
    }
  } catch (e) {
    return failed(e, sent, jpegs.length);
  }
  return { kind: "sent", member, count: jpegs.length, skipped };
}

/** The Upload Inbox ID of a Discord upload: from the post's ID, or the Retry press's ID. */
export function uploadIdOf(key: string): string {
  return `dc-${key}`;
}

function failed(e: unknown, sent: number, count: number): UploadOutcome {
  if (e instanceof SheetError) {
    return { kind: "failed", error: e.message, setup: e.setup, sent, count, ...(e.retryAfter ? { retryAfter: e.retryAfter } : {}) };
  }
  return { kind: "failed", error: "Something went wrong. Please try again.", setup: true, sent, count };
}
