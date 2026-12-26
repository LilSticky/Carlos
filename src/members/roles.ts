/**
 * Which Discord roles a member has, by their rank on the member list: Member for R1 to R4, for an R4 the R4 role on top
 * of it, Guest for everyone else. The member list decides; Carlos only copies it. An R5 is never touched, neither who is one on the
 * member list nor who has the R5 role: that role is given and taken by hand.
 */
export type AllianceRole = "r4" | "member" | "guest";
export const ALLIANCE_ROLES: readonly AllianceRole[] = ["r4", "member", "guest"];
export const ROLE_NAMES: Readonly<Record<AllianceRole, string>> = { r4: "R4", member: "Member", guest: "Guest" };

/** The Discord IDs of the three roles, and of the R5 role when the server has one. */
export type RoleIds = Readonly<Record<AllianceRole, string>> & { readonly r5?: string };

/** The role for a rank; "manual" for R5; undefined for something that is no rank, which changes nothing. */
export function roleForRank(rank: string | undefined): AllianceRole | "manual" | undefined {
  if (rank === "R5") return "manual";
  if (rank === "R4") return "r4";
  return rank === "R1" || rank === "R2" || rank === "R3" ? "member" : undefined;
}

/** The roles someone holds: an R4 is a Member too. */
const HOLDS: Readonly<Record<AllianceRole, readonly AllianceRole[]>> = { r4: ["member", "r4"], member: ["member"], guest: ["guest"] };

export interface RoleChange {
  readonly add: readonly string[];
  readonly remove: readonly string[];
}

/** What to change so that of the three roles only those of `want` are left (R4: Member and R4); undefined when nothing changes or it is an R5. */
export function roleChange(has: ReadonlySet<string>, want: AllianceRole, ids: RoleIds): RoleChange | undefined {
  if (ids.r5 && has.has(ids.r5)) return undefined;
  const add = HOLDS[want].filter((r) => !has.has(ids[r])).map((r) => ids[r]);
  const remove = ALLIANCE_ROLES.filter((r) => !HOLDS[want].includes(r) && has.has(ids[r])).map((r) => ids[r]);
  return add.length || remove.length ? { add, remove } : undefined;
}

const NAMES: Readonly<Record<AllianceRole | "r5", readonly string[]>> = {
  r5: ["r5"],
  r4: ["r4"],
  member: ["member", "members"],
  guest: ["guest", "guests"],
};

/**
 * Finds the roles on the server: by the ID from the settings, else by name (any case). A name two roles share counts
 * as not found, so Carlos never guesses. `missing` names what is not there; the R5 role may be missing.
 */
export function findRoles(
  roles: readonly { readonly id: string; readonly name: string }[],
  given: Readonly<Partial<Record<AllianceRole | "r5", string>>>,
): { readonly ids: RoleIds } | { readonly missing: readonly string[] } {
  const find = (key: AllianceRole | "r5"): string | undefined => {
    if (given[key]) return roles.find((r) => r.id === given[key])?.id;
    const named = roles.filter((r) => NAMES[key].includes(r.name.trim().toLowerCase()));
    return named.length === 1 ? named[0]!.id : undefined;
  };
  const r4 = find("r4");
  const member = find("member");
  const guest = find("guest");
  const r5 = find("r5");
  // an R5 role that is there but unclear (two of that name, a wrong ID) must not leave an R5 unprotected
  const unclearR5 = !r5 && (!!given.r5 || roles.some((r) => NAMES.r5.includes(r.name.trim().toLowerCase())));
  if (r4 && member && guest && !unclearR5) return { ids: { r4, member, guest, ...(r5 ? { r5 } : {}) } };
  return {
    missing: [...(r4 ? [] : ["R4"]), ...(member ? [] : ["Member"]), ...(guest ? [] : ["Guest"]), ...(unclearR5 ? ["R5"] : [])],
  };
}
