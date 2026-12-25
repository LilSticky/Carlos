import sharp, { type Metadata } from "sharp";

/**
 * When a screenshot was taken, as the member's device showed time ("2026-12-02 19:46:22"): from the picture's
 * own metadata (EXIF, XMP or PNG text), else from its file name (Android names screenshots
 * "Screenshot_20261202-194622_….jpg"). When the metadata says the device's offset from UTC, it follows the time
 * ("2026-12-02 19:46:22+01:00", see captureTime). Only this goes to the sheet, never the file name or other metadata:
 * the sheet dates screens that show no time with it instead of with the upload's arrival.
 */
export async function takenAt(bytes: Uint8Array, name: string): Promise<string | undefined> {
  return withName(await takenFromMetadata(bytes), takenFromName(name));
}

/** A capture time in the file name, or undefined. Long digit runs (Discord IDs) never count. */
export function takenFromName(name: string): string | undefined {
  // a date (with or without separators), then at least one separator, then the time
  const m = /(?<!\d)(20\d{2})([-_.]?)(\d{2})\2(\d{2})(?:[-_ T.]|\s+at\s+)+(\d{2})[-_.:h]?(\d{2})[-_.:m]?(\d{2})/i.exec(name);
  return m ? valid(m[1]!, m[3]!, m[4]!, m[5]!, m[6]!, m[7]!) : undefined;
}

/** The capture time the picture's metadata holds (captureTime), or undefined. */
export async function takenFromMetadata(bytes: Uint8Array): Promise<string | undefined> {
  let meta: Metadata;
  try {
    meta = await sharp(bytes, { failOn: "none" }).metadata();
  } catch {
    return undefined;
  }
  const texts = [meta.exif, meta.xmp].filter((b): b is Buffer => !!b).map((b) => b.toString("latin1"));
  for (const c of meta.comments ?? []) texts.push(c.text);
  return captureTime(texts);
}

/**
 * The capture time out of the texts of a picture's metadata, or undefined: the earliest, as the device's clock showed
 * it, with the device's offset when the metadata gives it away ("2026-12-02 19:46:22+01:00"): an EXIF offset, an
 * offset behind a time, or a UTC time next to the same moment in local time. A UTC time alone says when but not
 * where: "2026-12-02 18:46:22Z".
 */
export function captureTime(texts: readonly string[]): string | undefined {
  const local: number[] = []; // clock times without a zone, in ms as if they were UTC
  const utc: number[] = []; // "…Z" or "…+00:00", which many programs write whatever the zone
  const zoned: { at: number; offset: number }[] = [];
  const offsets = new Set<number>(); // EXIF OffsetTime…: a text of its own
  for (const text of texts) {
    // EXIF "2026:12:02 19:46:22", XMP and PNG text "2026-12-02T19:46:22.123+01:00"
    const stamp =
      /(20\d{2})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?: ?(Z(?![A-Za-z])|[+-]\d{2}:?\d{2}(?!\d)))?/g;
    for (const m of text.matchAll(stamp)) {
      const v = valid(m[1]!, m[2]!, m[3]!, m[4]!, m[5]!, m[6]!);
      if (!v) continue;
      const clock = clockMs(v);
      const offset = m[7] ? offsetMin(m[7]) : undefined;
      if (offset === undefined) local.push(clock);
      else if (offset === 0) utc.push(clock);
      else zoned.push({ at: clock - offset * 60_000, offset });
    }
    for (const m of text.matchAll(/(?<![\d.])[+-]\d{2}:\d{2}(?=[\0"<])/g)) {
      const offset = offsetMin(m[0]);
      if (offset !== undefined) offsets.add(offset);
    }
  }
  const first = (list: readonly number[]) => list.reduce((a, b) => Math.min(a, b));
  zoned.sort((a, b) => a.at - b.at);
  const device =
    (offsets.size === 1 ? [...offsets][0] : undefined) ??
    zoned[0]?.offset ??
    (local.length && utc.length ? offsetFromUtc(first(local), utc) : undefined);
  if (device !== undefined) {
    const at = first([...local.map((c) => c - device * 60_000), ...utc, ...zoned.map((z) => z.at)]);
    return clockText(at + device * 60_000) + offsetText(device);
  }
  if (local.length) return clockText(first(local));
  return utc.length ? `${clockText(first(utc))}Z` : undefined;
}

/** A UTC time from the metadata and the local time of the file name: together they tell the offset. */
function withName(meta: string | undefined, name: string | undefined): string | undefined {
  if (!meta?.endsWith("Z") || !name) return meta ?? name;
  const offset = offsetFromUtc(clockMs(name), [clockMs(meta)]);
  return offset === undefined ? name : name + offsetText(offset);
}

/** The offset (minutes) that makes a local clock time the same moment as one of the UTC times, give or take 5 s. */
function offsetFromUtc(local: number, utc: readonly number[]): number | undefined {
  for (const u of utc) {
    const offset = Math.round((local - u) / 900_000) * 15;
    if (Math.abs(local - u - offset * 60_000) <= 5_000 && realOffset(offset)) return offset;
  }
  return undefined;
}

/** "+01:00", "-0330" or "Z" in minutes; undefined when no time zone uses it. */
function offsetMin(text: string): number | undefined {
  if (text === "Z") return 0;
  const min = Number(text.slice(1, 3)) * 60 + Number(text.slice(-2));
  const offset = text[0] === "-" ? -min : min;
  return realOffset(offset) ? offset || 0 : undefined;
}

const realOffset = (min: number) => min >= -720 && min <= 840 && [0, 30, 45].includes(Math.abs(min) % 60);

function offsetText(min: number): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${min < 0 ? "-" : "+"}${p(Math.floor(Math.abs(min) / 60))}:${p(Math.abs(min) % 60)}`;
}

/** "2026-12-02 19:46:22…" in milliseconds as if it were UTC, and back. */
const clockMs = (text: string) => Date.parse(`${text.slice(0, 10)}T${text.slice(11, 19)}Z`);
const clockText = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");

function valid(y: string, mo: string, d: string, h: string, mi: string, s: string): string | undefined {
  const n = [mo, d, h, mi, s].map(Number) as [number, number, number, number, number];
  if (n[0] < 1 || n[0] > 12 || n[1] < 1 || n[1] > 31 || n[2] > 23 || n[3] > 59 || n[4] > 59) return undefined;
  return `${y}-${mo}-${d} ${h}:${mi}:${s}`;
}
