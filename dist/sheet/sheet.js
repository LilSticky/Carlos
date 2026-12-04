import { z } from "zod";
/** The most upload IDs one uploadRanks call takes (the sheet's limit). */
export const UPLOAD_RANKS_MAX = 50;
/** The sheet refused or could not be reached. The message is fit to show to the member. */
export class SheetError extends Error {
    setup;
    retryAfter;
    unreachable;
    constructor(message, 
    /** True when the fault is Carlos's setup (secret, link), so an officer must act. */
    setup = false, 
    /** Seconds until the sheet takes this again (a limit per hour that lifts by itself), when it said so. */
    retryAfter, 
    /**
     * True when the answer never came from the sheet or the web-app: no answer at all, or an error page of the host
     * in between, as while the web-app restarts. Watchers try again next round and say so only when it lasts.
     */
    unreachable = false) {
        super(message);
        this.setup = setup;
        this.retryAfter = retryAfter;
        this.unreachable = unreachable;
        this.name = "SheetError";
    }
}
export const NOT_CONNECTED = "Carlos is not connected to the alliance sheet (SHEET_SECRET does not match the sheet's BOT_SECRET). Tell an officer.";
const answer = z.union([
    z.object({ ok: z.literal(true) }).loose(),
    z.object({ ok: z.literal(false), error: z.string(), retryAfter: z.number().positive().optional() }),
]);
const names = z.array(z.string());
const uploadRankList = z.array(z.object({
    uploadId: z.string().min(1),
    status: z.enum(["waiting", "done", "gone"]),
    points: z.number().nullable(),
    rank: z.object({ tier: z.enum(["N", "R", "SR", "SSR", "UR"]), stars: z.number().int().min(1).max(6) }).nullable(),
}));
const recorderUploadList = z.array(z.object({
    uploadId: z.string().regex(/^(lap-[A-Za-z0-9-]{4,36}|web-[a-f0-9]{32})$/),
    member: z.string().min(1),
    at: z.iso.datetime(),
    count: z.number().int().min(1).max(10),
    via: z.enum(["recorder", "web"]).default("recorder"),
}));
function readable(schema, value) {
    const parsed = schema.safeParse(value);
    if (!parsed.success)
        throw new SheetError("The alliance sheet sent an answer Carlos cannot read.", true);
    return parsed.data;
}
/** The web-app's door for an area (https://<host>/door/<area>), which took over from the sheets' /exec links. */
const DOOR = /^https:\/\/[^/]+\/door\/[a-z]+$/i;
/**
 * The door itself always answers HTTP 200, so these come from Cloudflare or the host in front of it: 405 is what
 * the host answers a POST with while the web-app restarts (every deployment), 5xx while it is down or slow.
 */
const HOST_IN_BETWEEN = new Set([405, 502, 503, 504, 520, 521, 522, 523, 524, 530]);
/**
 * One call to a sheet's web app: { secret, action, ...extra } as JSON. Returns the answer when ok, else throws a
 * SheetError with the sheet's own text (or a setup problem). Bot.js in the sheets takes { action, args } and
 * answers { ok, result }.
 */
export async function callWebApp(options, action, extra = {}) {
    const timeoutMs = options.timeoutMs ?? 90_000;
    let res;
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
    }
    catch {
        throw new SheetError("The alliance sheet did not answer. Please try again in a few minutes.", false, undefined, true);
    }
    if (!res.ok && DOOR.test(options.url) && HOST_IN_BETWEEN.has(res.status)) {
        throw new SheetError(`The alliance web-app cannot be reached right now (HTTP ${res.status}); it may be restarting. Please try again in a minute.`, false, undefined, true);
    }
    if (!res.ok)
        throw new SheetError(`The alliance sheet answered with an error (HTTP ${res.status}). Please try again later.`);
    let body;
    try {
        body = await res.json();
    }
    catch {
        throw new SheetError("The alliance sheet sent an answer Carlos cannot read. Is its link the /exec link?", true);
    }
    const parsed = answer.safeParse(body);
    if (!parsed.success)
        throw new SheetError("The alliance sheet sent an answer Carlos cannot read.", true);
    if (!parsed.data.ok) {
        const { error, retryAfter } = parsed.data;
        if (error === "Not allowed.")
            throw new SheetError(NOT_CONNECTED, true);
        throw new SheetError(error, false, retryAfter);
    }
    return parsed.data;
}
export function createSheet(options) {
    /** One Bot.js action of Alliance Members; returns its result. */
    async function call(action, args = {}, timeoutMs) {
        const body = await callWebApp(timeoutMs ? { ...options, timeoutMs } : options, action, { args });
        const result = body["result"];
        if (!result || typeof result !== "object")
            throw new SheetError("The alliance sheet sent an answer Carlos cannot read.", true);
        return result;
    }
    async function list(action, field) {
        const parsed = names.safeParse((await call(action))[field]);
        if (!parsed.success)
            throw new SheetError("The alliance sheet sent an answer Carlos cannot read.", true);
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
            if (!uploadIds.length)
                return [];
            return readable(uploadRankList, (await call("uploadRanks", { uploadIds: [...uploadIds] }))["uploads"]);
        },
        async recorderUploads(since) {
            const list = readable(recorderUploadList, (await call("recorderUploads", { since: since.toISOString() }))["uploads"]);
            return list.map((u) => ({ ...u, at: new Date(u.at) }));
        },
        async recorderPicture(uploadId, index) {
            const b64 = (await call("recorderPicture", { uploadId, index }))["b64"];
            if (typeof b64 !== "string" || !b64)
                throw new SheetError("The alliance sheet sent an answer Carlos cannot read.", true);
            return new Uint8Array(Buffer.from(b64, "base64"));
        },
    };
}
//# sourceMappingURL=sheet.js.map