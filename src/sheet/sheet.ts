import { z } from "zod";

/**
 * Alliance Members, reached through the doPost of its web app (rebirth-sheets members/Bot.js, the upload actions
 * in members/BotActions.js and members/Uploads.js): the member and officer lists, and the screenshots members
 * post in Discord. Every answer is HTTP 200 with
 * { ok, ... } or { ok: false, error }: a web app cannot set a status code. fetch follows the web app's redirect to script.googleusercontent.com as a GET, which is what
 * Apps Script expects.
 */
export interface Sheet {
  /** Member names from the Members tab, sorted. */
  members(): Promise<string[]>;
  /** R4 and R5 names. */
  officers(): Promise<string[]>;
  /**
   * One picture (JPEG) of one upload, in order index 0 .. count - 1, all with the same uploadId. Returns the
   * member name as written in the sheet.
   */
  sendPicture(picture: PictureToSend): Promise<string>;
  /** What these uploads earned once read (up to UPLOAD_RANKS_MAX IDs per call). */
  uploadRanks(uploadIds: readonly string[]): Promise<UploadRank[]>;
  /**
   * LAP Recorder's uploads and the web page's shared uploads that arrived since then (two days back at most),
   * oldest first.
   */
  recorderUploads(since: Date): Promise<RecorderUpload[]>;
  /** Picture `index` of an upload recorderUploads listed (JPEG). */
  recorderPicture(uploadId: string, index: number): Promise<Uint8Array>;
}

/**
 * An upload a member sent straight to the web-app, not through Discord: with LAP Recorder, or shared from the
 * web-app's upload page (a whispered one is never listed).
 */
export interface RecorderUpload {
  readonly uploadId: string;
  readonly member: string;
  readonly at: Date;
  readonly count: number;
  readonly via: "recorder" | "web";
}

/** The most upload IDs one uploadRanks call takes (the sheet's limit). */
export const UPLOAD_RANKS_MAX = 50;

/** A rank like a covert op's: N, R, SR, SSR or UR with 1 to 6 stars. */
export interface IntelRank {
  readonly tier: "N" | "R" | "SR" | "SSR" | "UR";
  readonly stars: number;
}

/**
 * An upload as the Upload Inbox sees it: waiting (not read yet, or the reading failed), done (its intel points and
 * rank, rank null below the first step), gone (no such row, or rejected).
 */
export interface UploadRank {
  readonly uploadId: string;
  readonly status: "waiting" | "done" | "gone";
  readonly points: number | null;
  readonly rank: IntelRank | null;
}

export interface PictureToSend {
  readonly member: string;
  readonly uploadId: string;
  readonly index: number;
  readonly count: number;
  readonly jpeg: Uint8Array;
  /** When the screenshot was taken, as the device showed time ("2026-12-02 19:46:22"), when known. */
  readonly taken?: string;
}

/** The sheet refused or could not be reached. The message is fit to show to the member. */
export class SheetError extends Error {
  constructor(
    message: string,
    /** True when the fault is Carlos's setup (secret, link), so an officer must act. */
    readonly setup = false,
    /** Seconds until the sheet takes this again (a limit per hour that lifts by itself), when it said so. */
    readonly retryAfter?: number,
    /**
     * True when the answer never came from the sheet or the web-app: no answer at all, or an error page of the host
     * in between, as while the web-app restarts. Watchers try again next round and say so only when it lasts.
     */
    readonly unreachable = false,
  ) {
    super(message);
    this.name = "SheetError";
  }
}

export const NOT_CONNECTED =
  "Carlos is not connected to the alliance sheet (SHEET_SECRET does not match the sheet's BOT_SECRET). Tell an officer.";

const answer = z.union([
  z.object({ ok: z.literal(true) }).loose(),
  z.object({ ok: z.literal(false), error: z.string(), retryAfter: z.number().positive().optional() }),
]);
const names = z.array(z.string());

const uploadRankList = z.array(
  z.object({
    uploadId: z.string().min(1),
    status: z.enum(["waiting", "done", "gone"]),
    points: z.number().nullable(),
    rank: z.object({ tier: z.enum(["N", "R", "SR", "SSR", "UR"]), stars: z.number().int().min(1).max(6) }).nullable(),
  }),
);

const recorderUploadList = z.array(
  z.object({
    uploadId: z.string().regex(/^(lap-[A-Za-z0-9-]{4,36}|web-[a-f0-9]{32})$/),
    member: z.string().min(1),
    at: z.iso.datetime(),
    count: z.number().int().min(1).max(10),
    via: z.enum(["recorder", "web"]).default("recorder"),
  }),
);

function readable<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new SheetError("The alliance sheet sent an answer Carlos cannot read.", true);
  return parsed.data;
}

/** The web-app's door for an area (https://<host>/door/<area>), which took over from the sheets' /exec links. */
const DOOR = /^https:\/\/[^/]+\/door\/[a-z]+$/i;

/**
 * The door itself always answers HTTP 200, so these come from Cloudflare or the host in front of it: 405 is what
 * the host answers a POST with while the web-app restarts (every deployment), 5xx while it is down or slow.
 */
const HOST_IN_BETWEEN = new Set([405, 502, 503, 504, 520, 521, 522, 523, 524, 530]);

export interface SheetOptions {
  readonly url: string;
  readonly secret: string;
  readonly fetch: typeof globalThis.fetch;
  readonly timeoutMs?: number;
}

/**
 * One call to a sheet's web app: { secret, action, ...extra } as JSON. Returns the answer when ok, else throws a
 * SheetError with the sheet's own text (or a setup problem). Bot.js in the sheets takes { action, args } and
 * answers { ok, result }.
 */
export async function callWebApp(
  options: SheetOptions,
  action: string,
  extra: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  const timeoutMs = options.timeoutMs ?? 90_000;
  let res: Response;
  try {
    res = await options.fetch(options.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ secret: options.secret, action, ...extra }),
      // Apps Script answers with a redirect to script.googleusercontent.com; the web-app's door never redirects, and a
      // 307/308 to another host would carry the secret along in the body
      redirect: DOOR.test(options.url) ? "error" : "follow",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new SheetError("The alliance sheet did not answer. Please try again in a few minutes.", false, undefined, true);
  }
  if (!res.ok && DOOR.test(options.url) && HOST_IN_BETWEEN.has(res.status)) {
    throw new SheetError(
      `The alliance web-app cannot be reached right now (HTTP ${res.status}); it may be restarting. Please try again in a minute.`,
      false,
      undefined,
      true,
    );
  }
  if (!res.ok) throw new SheetError(`The alliance sheet answered with an error (HTTP ${res.status}). Please try again later.`);
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new SheetError("The alliance sheet sent an answer Carlos cannot read. Is its link the /exec link?", true);
  }
  const parsed = answer.safeParse(body);
  if (!parsed.success) throw new SheetError("The alliance sheet sent an answer Carlos cannot read.", true);
  if (!parsed.data.ok) {
    const { error, retryAfter } = parsed.data as { error: string; retryAfter?: number };
    if (error === "Not allowed.") throw new SheetError(NOT_CONNECTED, true);
    throw new SheetError(error, false, retryAfter);
  }
  return parsed.data;
}

export function createSheet(options: SheetOptions): Sheet {
  /** One Bot.js action of Alliance Members; returns its result. */
  async function call(action: string, args: Record<string, unknown> = {}, timeoutMs?: number): Promise<Record<string, unknown>> {
    const body = await callWebApp(timeoutMs ? { ...options, timeoutMs } : options, action, { args });
    const result = body["result"];
    if (!result || typeof result !== "object") throw new SheetError("The alliance sheet sent an answer Carlos cannot read.", true);
    return result as Record<string, unknown>;
  }

  async function list(action: string, field: string): Promise<string[]> {
    const parsed = names.safeParse((await call(action))[field]);
    if (!parsed.success) throw new SheetError("The alliance sheet sent an answer Carlos cannot read.", true);
    return parsed.data;
  }

  return {
    members: () => list("members", "members"),
    officers: () => list("officers", "officers"),
    async sendPicture(p) {
      const body = await call("picture", {
        name: p.member,
        uploadId: p.uploadId,
        index: p.index,
        count: p.count,
        b64: Buffer.from(p.jpeg).toString("base64"),
        ...(p.taken ? { taken: p.taken } : {}),
      });
      return typeof body["member"] === "string" ? body["member"] : p.member;
    },
    async uploadRanks(uploadIds) {
      if (!uploadIds.length) return [];
      return readable(uploadRankList, (await call("uploadRanks", { uploadIds: [...uploadIds] }))["uploads"]);
    },
    async recorderUploads(since) {
      const list = readable(recorderUploadList, (await call("recorderUploads", { since: since.toISOString() }))["uploads"]);
      return list.map((u) => ({ ...u, at: new Date(u.at) }));
    },
    async recorderPicture(uploadId, index) {
      const b64 = (await call("recorderPicture", { uploadId, index }))["b64"];
      if (typeof b64 !== "string" || !b64) throw new SheetError("The alliance sheet sent an answer Carlos cannot read.", true);
      return new Uint8Array(Buffer.from(b64, "base64"));
    },
  };
}
