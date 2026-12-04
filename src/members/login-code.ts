import { z } from "zod";
import type { CallSheet } from "../exports/exports.js";
import { SheetError } from "../sheet/sheet.js";

/**
 * Login codes sign members in on the alliance website. /login gives a member their own code, only to them (for the
 * member their Discord account is linked to with /iam); /lead key lets an officer make one for any member, to send on
 * by in-game mail. A new code replaces only the member's earlier code (the browsers signed in with it are signed out);
 * their recorder key stays. The web-app makes it (members door action `loginCode`) and keeps only its hash; Carlos
 * shows it once. Only the web-app has login codes: the sheets never had them.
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

/** /login: as /lead key, or "who" when the caller has not told Carlos who they are (/iam). */
export type OwnLoginCodeOutcome = LoginCodeOutcome | { readonly kind: "who" };

const made = z.object({ code: z.string().regex(/^[2-9A-HJ-NP-Z]{4}(-[2-9A-HJ-NP-Z]{4}){3}$/), member: z.string().min(1) });

const DOOR = /^(https:\/\/[^/]+)\/door\/members$/i;

/** The website's address when MEMBERS_URL is the web-app's members door; undefined for a sheet's /exec link. */
export function websiteOf(membersUrl: string | undefined): string | undefined {
  return DOOR.exec(membersUrl ?? "")?.[1];
}

const NO_SITE = "Login codes come from the alliance website, and Carlos has no link to it yet.";

/** /lead key: a new code for the member `name`, asked by the officer `officerId`. */
export async function loginCode(officerId: string, name: string, deps: LoginCodeDeps): Promise<LoginCodeOutcome> {
  return makeCode(name, deps.memberOf(officerId), deps);
}

/** /login: a new code for the caller's own linked member, never anyone else's. */
export async function ownLoginCode(discordId: string, deps: LoginCodeDeps): Promise<OwnLoginCodeOutcome> {
  if (!websiteOf(deps.membersUrl)) return { kind: "failed", error: NO_SITE };
  const name = deps.memberOf(discordId);
  if (!name) return { kind: "who" };
  return makeCode(name, name, deps);
}

async function makeCode(name: string, by: string | undefined, deps: LoginCodeDeps): Promise<LoginCodeOutcome> {
  const site = websiteOf(deps.membersUrl);
  if (!site) return { kind: "failed", error: NO_SITE };
  try {
    const r = made.safeParse(await deps.callSheet("members", "loginCode", { name, ...(by ? { by } : {}) }));
    if (!r.success) throw new SheetError("The web-app sent an answer Carlos cannot read.", true);
    return { kind: "code", member: r.data.member, code: r.data.code, site };
  } catch (e) {
    return { kind: "failed", error: e instanceof SheetError ? e.message : "Something went wrong. Please try again." };
  }
}
