import type { LinkStore } from "../storage/link-store.js";

export interface WebLink {
  readonly discordId: string;
  readonly member: string;
  /** The member's rank (R1 to R5), for their Discord role; an older web-app does not send it. */
  readonly rank?: string;
}

export interface LinkSyncResult {
  /** Links Carlos did not have (or had for another name), copied from the web-app. */
  readonly restored: readonly string[];
  /** Links only Carlos had, now forgotten: the web-app unlinked them, or the member left. */
  readonly dropped: readonly string[];
  /** Links only Carlos has, made within the last hour: their copy to the web-app may have failed, so send it again. */
  readonly resend: readonly WebLink[];
}

const FRESH_MS = 60 * 60_000;

/** Reads the web-app's links (members action `links`). */
export function readWebLinks(result: unknown): WebLink[] {
  const list = (result as { links?: unknown } | undefined)?.links;
  if (!Array.isArray(list)) throw new Error("The web-app sent no list of links.");
  return list.filter(
    (l): l is WebLink =>
      typeof l === "object" && l !== null && typeof l.discordId === "string" && typeof l.member === "string" && !!l.member,
  );
}

/**
 * Makes Carlos's own links match the web-app's. Since the switch-over the web-app keeps the links (members sign in
 * with them, officers unlink there), and Carlos copies each new /iam there; so the web-app wins. A link Carlos lost
 * comes back, a link the web-app no longer has goes, unless it is less than an hour old (then it is sent again).
 * An empty list from the web-app never wipes Carlos's links.
 */
export function syncLinks(web: readonly WebLink[], links: Pick<LinkStore, "all" | "link" | "release" | "unlink" | "memberOf">, now: Date): LinkSyncResult {
  const restored: string[] = [];
  const dropped: string[] = [];
  const resend: WebLink[] = [];
  const known = new Set(web.map((l) => l.discordId));
  for (const l of web) {
    if (links.memberOf(l.discordId) === l.member) continue;
    links.release(l.member); // one account per member, as on the web-app
    links.link(l.discordId, l.member, now);
    restored.push(l.member);
  }
  if (web.length) {
    for (const l of links.all()) {
      if (known.has(l.discordId)) continue;
      if (now.getTime() - Date.parse(l.linkedAt) < FRESH_MS) {
        resend.push({ discordId: l.discordId, member: l.member });
        continue;
      }
      links.unlink(l.discordId);
      dropped.push(l.member);
    }
  }
  return { restored, dropped, resend };
}
