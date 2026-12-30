import type { Client, Guild, GuildMember } from "discord.js";
import type { CallSheet } from "../exports/exports.js";
import type { WebLink } from "../members/link-sync.js";
import { ALLIANCE_ROLES, findRoles, ROLE_NAMES, roleChange, roleForRank, type AllianceRole, type RoleIds } from "../members/roles.js";
import type { RoleStore } from "../storage/role-store.js";

/** off: Carlos leaves roles alone. preview: he only logs what he would change. on: he changes them. */
export type RoleMode = "off" | "preview" | "on";

export interface RoleKeeperDeps {
  readonly mode: RoleMode;
  readonly guildId: string;
  /** Role IDs from the settings; the others are found by name. */
  readonly given: Readonly<Partial<Record<AllianceRole | "r5", string>>>;
  readonly callSheet: CallSheet;
  readonly store: RoleStore;
  /** Carlos's own link of an account: one just made may not have reached the web-app yet. */
  readonly memberOf: (discordId: string) => string | undefined;
  readonly now: () => Date;
  readonly log: (line: string) => void;
}

/** More members than this gone at once looks like a broken member list: they keep their role for a day first. */
export const MANY_GONE = 10;
export const MANY_GONE_WAIT_MS = 24 * 60 * 60_000;
/** Discord takes at most 100 accounts per request. */
const CHUNK = 100;

/**
 * Keeps the Discord roles R4, Member and Guest in step with the member list: at once when an account is linked or
 * joins the server, and for everyone with each link sync (every 10 minutes), so a new rank or a member who left
 * reaches Discord by itself.
 */
export class RoleKeeper {
  private client: Client | undefined;
  /** The last line logged per account or problem, so each is logged once. */
  private readonly said = new Map<string, string>();

  constructor(private readonly d: RoleKeeperDeps) {}

  attach(client: Client): void {
    this.client = client;
  }

  /** The whole server, from the web-app's links. */
  async sync(links: readonly WebLink[]): Promise<void> {
    if (this.d.mode === "off" || !this.client?.isReady() || !links.length) return;
    try {
      if (!links.some((l) => l.rank)) {
        this.say("problem", "the website sends no ranks yet, nothing changed.");
        return;
      }
      const guild = await this.client.guilds.fetch(this.d.guildId);
      const ids = await this.roles(guild);
      if (!ids) return;
      const linked = new Set(links.map((l) => l.discordId));
      for (const id of linked) this.d.store.seen(id);
      const lost = this.d.store.all().filter((id) => !linked.has(id) && !this.d.memberOf(id));
      const now = this.d.now();
      const since = new Map(lost.map((id) => [id, this.d.store.gone(id, now)]));
      const due = lost.length > MANY_GONE ? lost.filter((id) => now.getTime() - since.get(id)!.getTime() >= MANY_GONE_WAIT_MS) : lost;
      if (due.length < lost.length) {
        this.say("many", `${lost.length - due.length} members left the member list at once. They keep their role for a day, in case the list is wrong.`);
      } else this.said.delete("many");

      const present = await fetchMembers(guild, [...linked, ...due]);
      // without this line, a round that changes nothing looks the same as one that found nobody
      const here = links.filter((l) => present.has(l.discordId));
      const count = (role: AllianceRole | "manual") => here.filter((l) => roleForRank(l.rank) === role).length;
      this.say(
        "round",
        `${links.length} linked members, ${here.length} of them on the server: ${count("r4")} R4, ${count("member")} Member, ${count("manual")} R5 (left alone); ${due.length} left the alliance.`,
      );
      for (const l of links) {
        const want = roleForRank(l.rank);
        const m = present.get(l.discordId);
        if (m && want && want !== "manual") await this.give(m, want, ids, l.member);
      }
      for (const id of due) {
        const m = present.get(id);
        // whoever left the server too has no roles to take
        const done = m ? await this.give(m, "guest", ids, m.displayName) : true;
        if (done && this.d.mode === "on") this.d.store.forget(id);
      }
      this.said.delete("problem");
    } catch (e) {
      this.say("problem", `not updated: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /**
   * One account right now: after it was linked, or when it joined the server. Without a link it becomes a Guest only
   * with `guest` (a newcomer). Returns the name of the role it has now, undefined when Carlos changed nothing.
   */
  async one(discordId: string, guest = false): Promise<string | undefined> {
    if (this.d.mode === "off" || !this.client?.isReady()) return undefined;
    try {
      // a newcomer Carlos does not know is a Guest, also while the website does not answer
      const stranger = guest && !this.d.memberOf(discordId);
      const who = (await this.d.callSheet("members", "whoIs", { discordId }).catch((e: unknown) => {
        if (stranger) return null;
        throw e;
      })) as { member?: unknown; rank?: unknown } | null;
      const known = typeof who?.member === "string" && typeof who.rank === "string";
      const want = known ? roleForRank(who.rank as string) : guest ? "guest" : undefined;
      if (known) this.d.store.seen(discordId);
      if (!want || want === "manual") return undefined;
      const guild = await this.client.guilds.fetch(this.d.guildId);
      const ids = await this.roles(guild);
      if (!ids) return undefined;
      const m = await guild.members.fetch({ user: discordId, force: true });
      const done = await this.give(m, want, ids, known ? (who.member as string) : m.displayName);
      return done && this.d.mode === "on" && m.roles.cache.has(ids[want]) ? ROLE_NAMES[want] : undefined;
    } catch (e) {
      this.say(discordId, `<${discordId}> not updated: ${e instanceof Error ? e.message : String(e)}`);
      return undefined;
    }
  }

  /** Whether the account has the Member, R4 or R5 role: someone let them in already. False when Carlos cannot tell. */
  async trusted(discordId: string): Promise<boolean> {
    if (!this.client?.isReady()) return false;
    try {
      const guild = await this.client.guilds.fetch(this.d.guildId);
      const found = findRoles([...(await guild.roles.fetch()).values()].map((r) => ({ id: r.id, name: r.name })), this.d.given);
      if ("missing" in found) return false;
      const { member, r4, r5 } = found.ids;
      const m = await guild.members.fetch({ user: discordId, force: true });
      return [member, r4, r5].some((id) => id !== undefined && m.roles.cache.has(id));
    } catch {
      return false;
    }
  }

  /** The roles on the server, or undefined (logged) when one is missing or Carlos may not give it. */
  private async roles(guild: Guild): Promise<RoleIds | undefined> {
    const all = await guild.roles.fetch();
    const found = findRoles([...all.values()].map((r) => ({ id: r.id, name: r.name })), this.d.given);
    if ("missing" in found) {
      this.say("problem", `nothing changed, because these roles were not found or exist twice: ${found.missing.join(", ")}.`);
      return undefined;
    }
    // in the preview, too: it says what is missing before anything is switched on
    const locked = ALLIANCE_ROLES.filter((r) => !all.get(found.ids[r])?.editable);
    if (locked.length) {
      this.say(
        "locked",
        `Carlos may not give ${locked.map((r) => ROLE_NAMES[r]).join(", ")}. He needs the permission Manage Roles, and his own role must stand above these in Server Settings > Roles.`,
      );
      return this.d.mode === "preview" ? found.ids : undefined;
    }
    this.said.delete("locked");
    return found.ids;
  }

  /** True when the member has the role now, or (preview) would need no more than the logged change. */
  private async give(m: GuildMember, want: AllianceRole, ids: RoleIds, name: string): Promise<boolean> {
    if (m.user.bot) return true;
    const change = roleChange(new Set(m.roles.cache.keys()), want, ids);
    if (!change) {
      this.said.delete(m.id);
      return true;
    }
    const nameOf = (id: string) => ROLE_NAMES[ALLIANCE_ROLES.find((r) => ids[r] === id)!];
    const what = `${name} (${m.id}): ${[...change.remove.map((id) => `-${nameOf(id)}`), ...change.add.map((id) => `+${nameOf(id)}`)].join(" ")}`;
    if (this.d.mode === "preview") {
      this.say(m.id, `preview, not changed: ${what}`);
      return true;
    }
    try {
      // the new role first: if the second step fails, nobody is left without one
      if (change.add.length) await m.roles.add([...change.add], "Alliance member list");
      if (change.remove.length) await m.roles.remove([...change.remove], "Alliance member list");
      this.said.delete(m.id);
      this.d.log(`Roles: ${what}`);
      return true;
    } catch (e) {
      this.say(m.id, `${what} failed: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  }

  private say(key: string, line: string): void {
    if (this.said.get(key) === line) return;
    this.said.set(key, line);
    this.d.log(`Roles: ${line}`);
  }
}

/** The accounts that are on the server, with their roles as they are now. Asking by ID needs no privileged intent. */
async function fetchMembers(guild: Guild, ids: readonly string[]): Promise<Map<string, GuildMember>> {
  const found = new Map<string, GuildMember>();
  for (let i = 0; i < ids.length; i += CHUNK) {
    for (const [id, m] of await guild.members.fetch({ user: ids.slice(i, i + CHUNK) })) found.set(id, m);
  }
  return found;
}
