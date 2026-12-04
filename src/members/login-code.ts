import { z } from "zod";
import type { CallSheet } from "../exports/exports.js";
import { SheetError } from "../sheet/sheet.js";

/**
 * /lead key: an officer makes a new login code for a member, to send on by in-game mail. The code signs the member in
 * on the alliance website (for members without Discord) and is their overlay key in a form one can type, so it
 * replaces any key they had. The web-app makes it (members door action `loginCode`) and keeps only its hash; Carlos
 * shows it once, only to the officer. Only the web-app has login codes: the sheets never had them.
 */
export interface LoginCodeDeps {
  /** The member name of a Discord account, for the web-app's audit of who made the code. */
  readonly memberOf: (discordId: string) => string | undefined;
  readonly callSheet: CallSheet;
  /** The web-app's members door (MEMBERS_URL); the website is its origin. */
  readonly membersUrl: string;
}

export type LoginCodeOutcome =
  | { readonly kind: "code"; readonly member: string; readonly code: string; readonly site: string }
  | { readonly kind: "failed"; readonly error: string };

const made = z.object({ code: z.string().regex(/^[2-9A-HJ-NP-Z]{4}(-[2-9A-HJ-NP-Z]{4}){3}$/), member: z.string().min(1) });

const DOOR = /^(https:\/\/[^/]+)\/door\/members$/i;

/** The website's address when MEMBERS_URL is the web-app's members door; undefined for a sheet's /exec link. */
export function websiteOf(membersUrl: string | undefined): string | undefined {
  return DOOR.exec(membersUrl ?? "")?.[1];
}

export async function loginCode(officerId: string, name: string, deps: LoginCodeDeps): Promise<LoginCodeOutcome> {
  const site = websiteOf(deps.membersUrl);
  if (!site) return { kind: "failed", error: "Login codes come from the alliance website, and Carlos has no link to it yet." };
  const by = deps.memberOf(officerId);
  try {
    const r = made.safeParse(await deps.callSheet("members", "loginCode", { name, ...(by ? { by } : {}) }));
    if (!r.success) throw new SheetError("The web-app sent an answer Carlos cannot read.", true);
    return { kind: "code", member: r.data.member, code: r.data.code, site };
  } catch (e) {
    return { kind: "failed", error: e instanceof SheetError ? e.message : "Something went wrong. Please try again." };
  }
}
