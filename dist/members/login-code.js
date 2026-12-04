import { z } from "zod";
import { SheetError } from "../sheet/sheet.js";
const made = z.object({ code: z.string().regex(/^[2-9A-HJ-NP-Z]{4}(-[2-9A-HJ-NP-Z]{4}){3}$/), member: z.string().min(1) });
const DOOR = /^(https:\/\/[^/]+)\/door\/members$/i;
/** The website's address when MEMBERS_URL is the web-app's members door; undefined for a sheet's /exec link. */
export function websiteOf(membersUrl) {
    return DOOR.exec(membersUrl ?? "")?.[1];
}
const NO_SITE = "Login codes come from the alliance website, and Carlos has no link to it yet.";
/** /lead key: a new code for the member `name`, asked by the officer `officerId`. */
export async function loginCode(officerId, name, deps) {
    return makeCode(name, deps.memberOf(officerId), deps);
}
/** /login: a new code for the caller's own linked member, never anyone else's. */
export async function ownLoginCode(discordId, deps) {
    if (!websiteOf(deps.membersUrl))
        return { kind: "failed", error: NO_SITE };
    const name = deps.memberOf(discordId);
    if (!name)
        return { kind: "who" };
    return makeCode(name, name, deps);
}
async function makeCode(name, by, deps) {
    const site = websiteOf(deps.membersUrl);
    if (!site)
        return { kind: "failed", error: NO_SITE };
    try {
        const r = made.safeParse(await deps.callSheet("members", "loginCode", { name, ...(by ? { by } : {}) }));
        if (!r.success)
            throw new SheetError("The web-app sent an answer Carlos cannot read.", true);
        return { kind: "code", member: r.data.member, code: r.data.code, site };
    }
    catch (e) {
        return { kind: "failed", error: e instanceof SheetError ? e.message : "Something went wrong. Please try again." };
    }
}
//# sourceMappingURL=login-code.js.map