import { z } from "zod";
import { SheetError } from "../sheet/sheet.js";
// the web-app's door makes 24 random bytes as base64url (32 characters)
const newKey = z.object({ key: z.string().regex(/^[A-Za-z0-9_-]{32}$/), member: z.string().min(1) });
const revoked = z.object({ revoked: z.boolean(), member: z.string().min(1) });
/** The prefix of a connect code, so the app can tell it from anything else pasted. */
export const CONNECT_PREFIX = "LAPR1.";
/** One text for the app: LAPR1.<base64url of {"url","key"}>. */
export function connectCode(url, key) {
    return CONNECT_PREFIX + Buffer.from(JSON.stringify({ url, key }), "utf8").toString("base64url");
}
export async function recorderKey(discordId, revoke, deps) {
    const name = deps.memberOf(discordId);
    if (!name)
        return { kind: "who" };
    try {
        if (revoke) {
            const r = revoked.safeParse(await deps.callSheet("members", "recorderRevoke", { name }));
            if (!r.success)
                throw new SheetError("The alliance sheet sent an answer Carlos cannot read.", true);
            return { kind: "revoked", member: r.data.member, had: r.data.revoked };
        }
        const r = newKey.safeParse(await deps.callSheet("members", "recorderKey", { name }));
        if (!r.success)
            throw new SheetError("The alliance sheet sent an answer Carlos cannot read.", true);
        return { kind: "key", member: r.data.member, code: connectCode(deps.membersUrl, r.data.key) };
    }
    catch (e) {
        return { kind: "failed", error: e instanceof SheetError ? e.message : "Something went wrong. Please try again." };
    }
}
//# sourceMappingURL=recorder.js.map