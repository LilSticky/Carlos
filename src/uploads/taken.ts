import sharp, { type Metadata } from "sharp";

/**
 * When a screenshot was taken, as the member's device showed time ("2026-12-02 19:46:22"): from the picture's
 * own metadata (EXIF, XMP or PNG text), else from its file name (Android names screenshots
 * "Screenshot_20261202-194622_….jpg"). Only this time goes to the sheet, never the file name or other metadata:
 * the sheet dates screens that show no time with it instead of with the upload's arrival.
 */
export async function takenAt(bytes: Uint8Array, name: string): Promise<string | undefined> {
  return (await takenFromMetadata(bytes)) ?? takenFromName(name);
}

/** A capture time in the file name, or undefined. Long digit runs (Discord IDs) never count. */
export function takenFromName(name: string): string | undefined {
  // a date (with or without separators), then at least one separator, then the time
  const m = /(?<!\d)(20\d{2})([-_.]?)(\d{2})\2(\d{2})(?:[-_ T.]|\s+at\s+)+(\d{2})[-_.:h]?(\d{2})[-_.:m]?(\d{2})/i.exec(name);
  return m ? valid(m[1]!, m[3]!, m[4]!, m[5]!, m[6]!, m[7]!) : undefined;
}

/** The earliest capture time the picture's metadata holds, or undefined. */
export async function takenFromMetadata(bytes: Uint8Array): Promise<string | undefined> {
  let meta: Metadata;
  try {
    meta = await sharp(bytes, { failOn: "none" }).metadata();
  } catch {
    return undefined;
  }
  const texts = [meta.exif, meta.xmp].filter((b): b is Buffer => !!b).map((b) => b.toString("latin1"));
  for (const c of meta.comments ?? []) texts.push(c.text);
  const found: string[] = [];
  for (const t of texts) {
    // EXIF "2026:12:02 19:46:22", XMP and PNG text "2026-12-02T19:46:22" (an offset after it changes nothing:
    // the clock time is what the device showed)
    for (const m of t.matchAll(/(20\d{2})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/g)) {
      const v = valid(m[1]!, m[2]!, m[3]!, m[4]!, m[5]!, m[6]!);
      if (v) found.push(v);
    }
  }
  return found.sort()[0];
}

function valid(y: string, mo: string, d: string, h: string, mi: string, s: string): string | undefined {
  const n = [mo, d, h, mi, s].map(Number) as [number, number, number, number, number];
  if (n[0] < 1 || n[0] > 12 || n[1] < 1 || n[1] > 31 || n[2] > 23 || n[3] > 59 || n[4] > 59) return undefined;
  return `${y}-${mo}-${d} ${h}:${mi}:${s}`;
}
