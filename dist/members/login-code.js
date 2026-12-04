import { z } from "zod";
import { SheetError } from "../sheet/sheet.js";
const made = z.object({ code: z.string().regex(/^[2-9A-HJ-NP-Z]{4}(-[2-9A-HJ-NP-Z]{4}){3}$/), member: z.string().min(1) });
const DOOR = /^(https:\/\/[^/]+)\/door\/members$/i;
/** The website's address when MEMBERS_URL is the web-app's members door; undefined for a sheet's /exec link. */
export function websiteOf(membersUrl) {
    return DOOR.exec(membersUrl ?? "")?.[1];
}
export async function loginCode(officerId, name, deps) {
    const site = websiteOf(deps.membersUrl);
    if (!site)
        return { kind: "failed", error: "Login codes come from the alliance website, and Carlos has no link to it yet." };
    const by = deps.memberOf(officerId);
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