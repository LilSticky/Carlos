export const ALLIANCE_ROLES = ["r4", "member", "guest"];
export const ROLE_NAMES = { r4: "R4", member: "Member", guest: "Guest" };
/** The role for a rank; "manual" for R5; undefined for something that is no rank, which changes nothing. */
export function roleForRank(rank) {
    if (rank === "R5")
        return "manual";
    if (rank === "R4")
        return "r4";
    return rank === "R1" || rank === "R2" || rank === "R3" ? "member" : undefined;
}
/** The roles someone holds: an R4 is a Member too. */
const HOLDS = { r4: ["member", "r4"], member: ["member"], guest: ["guest"] };
/** What to change so that of the three roles only those of `want` are left (R4: Member and R4); undefined when nothing changes or it is an R5. */
export function roleChange(has, want, ids) {
    if (ids.r5 && has.has(ids.r5))
        return undefined;
    const add = HOLDS[want].filter((r) => !has.has(ids[r])).map((r) => ids[r]);
    const remove = ALLIANCE_ROLES.filter((r) => !HOLDS[want].includes(r) && has.has(ids[r])).map((r) => ids[r]);
    return add.length || remove.length ? { add, remove } : undefined;
}
const NAMES = {
    r5: ["r5"],
    r4: ["r4"],
    member: ["member", "members"],
    guest: ["guest", "guests"],
};
/**
 * Finds the roles on the server: by the ID from the settings, else by name (any case). A name two roles share counts
 * as not found, so Carlos never guesses. `missing` names what is not there; the R5 role may be missing.
 */
export function findRoles(roles, given) {
    const find = (key) => {
        if (given[key])
            return roles.find((r) => r.id === given[key])?.id;
        const named = roles.filter((r) => NAMES[key].includes(r.name.trim().toLowerCase()));
        return named.length === 1 ? named[0].id : undefined;
    };
    const r4 = find("r4");
    const member = find("member");
    const guest = find("guest");
    const r5 = find("r5");
    // an R5 role that is there but unclear (two of that name, a wrong ID) must not leave an R5 unprotected
    const unclearR5 = !r5 && (!!given.r5 || roles.some((r) => NAMES.r5.includes(r.name.trim().toLowerCase())));
    if (r4 && member && guest && !unclearR5)
        return { ids: { r4, member, guest, ...(r5 ? { r5 } : {}) } };
    return {
        missing: [...(r4 ? [] : ["R4"]), ...(member ? [] : ["Member"]), ...(guest ? [] : ["Guest"]), ...(unclearR5 ? ["R5"] : [])],
    };
}
//# sourceMappingURL=roles.js.map