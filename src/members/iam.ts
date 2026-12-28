import { SheetError } from "../sheet/sheet.js";
import { findTypedMember } from "./members.js";

export interface LinkPort {
  memberOf(discordId: string): string | undefined;
  holderOf(member: string, except: string): string | undefined;
  link(discordId: string, member: string, at: Date): void;
  release(member: string): void;
}

export interface IamDeps {
  readonly names: () => Promise<string[]>;
  readonly links: LinkPort;
  readonly now: () => Date;
  /**
   * The R4s and R5s. Nobody links themselves to one of these names: it brings the R4 role and the officer pages of the
   * website, and the first to pick a free name would get them. An officer does it with /lead link.
   */
  readonly officers?: () => Promise<string[]>;
  /** Whether an R4 or R5 has to confirm this account first: anyone who does not have the Member role yet. */
  readonly needsApproval?: (discordId: string) => Promise<boolean>;
  /**
   * Since the switch-over the web-app signs members in by their Discord link, so each new link is sent there too
   * (members action `link`). Best effort: Carlos's own link stands even when the web-app does not answer.
   */
  readonly mirror?: (discordId: string, member: string) => Promise<void>;
  /**
   * Takes a link away in the web-app too (members action `unlink`), when /lead link moves a name to another account:
   * the web-app keys its links by Discord account, so the old account would otherwise keep signing in as that member.
   */
  readonly unmirror?: (discordId: string) => Promise<void>;
}

export type IamOutcome =
  | { readonly kind: "linked"; readonly member: string }
  | { readonly kind: "unchanged"; readonly member: string }
  | { readonly kind: "locked"; readonly member: string }
  | { readonly kind: "unknown"; readonly typed: string }
  | { readonly kind: "pending"; readonly member: string }
  | { readonly kind: "officer-name"; readonly member: string }
  | { readonly kind: "taken"; readonly member: string }
  | { readonly kind: "failed"; readonly error: string };

/**
 * /iam: a member says which name on the member list is theirs. A name held by another account stays theirs, and once
 * linked an account keeps its name while that name is on the member list: only an officer moves or removes it
 * (/lead link, the website's admin page).
 */
export async function claimName(discordId: string, typed: string, deps: IamDeps): Promise<IamOutcome> {
  const member = await lookUp(typed, deps);
  if (typeof member !== "string") return member;
  const current = deps.links.memberOf(discordId);
  if (current === member) return { kind: "unchanged", member };
  // a name that left the member list (renamed, or back after leaving) no longer holds the account
  if (current && (await deps.names()).includes(current)) return { kind: "locked", member: current };
  if (deps.links.holderOf(member, discordId)) return { kind: "taken", member };
  try {
    if ((await deps.officers?.())?.includes(member)) return { kind: "officer-name", member };
  } catch (e) {
    return { kind: "failed", error: e instanceof SheetError ? e.message : "Something went wrong. Please try again." };
  }
  if (await deps.needsApproval?.(discordId)) return { kind: "pending", member };
  deps.links.link(discordId, member, deps.now());
  await mirrorLink(discordId, member, deps);
  return { kind: "linked", member };
}

/** /lead link: an officer sets which member a Discord account is, taking the name from any other account. */
export async function assignName(discordId: string, typed: string, deps: IamDeps): Promise<IamOutcome> {
  const member = await lookUp(typed, deps);
  if (typeof member !== "string") return member;
  const previous = deps.links.holderOf(member, discordId);
  deps.links.release(member);
  deps.links.link(discordId, member, deps.now());
  if (previous) {
    try {
      await deps.unmirror?.(previous);
    } catch {
      // best effort like mirrorLink; an officer can repeat /lead link
    }
  }
  await mirrorLink(discordId, member, deps);
  return { kind: "linked", member };
}

async function lookUp(typed: string, deps: IamDeps): Promise<string | IamOutcome> {
  let names: string[];
  try {
    names = await deps.names();
  } catch (e) {
    return { kind: "failed", error: e instanceof SheetError ? e.message : "Something went wrong. Please try again." };
  }
  return findTypedMember(names, typed) ?? { kind: "unknown", typed: typed.trim() };
}

async function mirrorLink(discordId: string, member: string, deps: IamDeps): Promise<void> {
  try {
    await deps.mirror?.(discordId, member);
  } catch {
    // the web-app gets the link with the next /iam or the link import; the member is linked in Carlos either way
  }
}
