import { ButtonStyle, ComponentType, type APIActionRowComponent, type APIButtonComponent, type APIEmbed } from "discord.js";
import { cardEmbeds, sideLabel, type CardAnswer } from "../cards/card.js";
import type { Person } from "../cards/people.js";
import { fold } from "../members/members.js";
import { playerEmbed, type TrackerPlayer } from "./tracker.js";

/**
 * /tracker: a player from the Last Asylum Tracker by name, with what our sheets know about them. The name is
 * suggested from the sheets (our members and players seen in reports); where a sheet knows the player's uid, the
 * suggestion carries it, so the tracker is asked by uid. Anything else typed goes to the tracker as a complete
 * name. Under the card: Update (asks the tracker again) and a link to the Kingdom's map, where Update Map refreshes
 * the tracker's data.
 */

/** Our Kingdom: its map is linked when the tracker does not say a player's Kingdom. */
export const OUR_KINGDOM = "330";

/** The custom id of the Update button: `tracker:update:<uid>`. */
export const TRACKER_UPDATE = "tracker:update:";
/** The pick list when several players share a name. */
export const TRACKER_PICK = "tracker:pick";

const UID = /^\d{6,20}$/;

/** The tracker's map page of a Kingdom; Update Map there refreshes the data. */
export function mapPage(kingdom: string | undefined): string {
  return `https://lastasylumtracker.com/map?kid=${kingdom || OUR_KINGDOM}`;
}

/**
 * Up to 25 autocomplete choices: names that start with the text first, members before others. A choice whose uid
 * is known sends the uid; the others send the name.
 */
export function suggestTracker(people: readonly Person[], typed: string): { name: string; value: string }[] {
  const key = fold(typed);
  const rank = (p: Person) => (fold(p.name).startsWith(key) ? 0 : 2) + (p.member ? 0 : 1) + (p.uid ? 0 : 0.5);
  const seen = new Set<string>();
  return people
    .filter((p) => !key || fold(p.name).includes(key))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
    .filter((p) => {
      const id = p.uid || `${fold(p.name)}#${p.kingdom ?? ""}`;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .slice(0, 25)
    .map((p) => ({ name: `${p.name}${p.member ? "" : `  ${sideLabel(p)}`}`.slice(0, 100), value: (p.uid || p.name).slice(0, 100) }));
}

/** What the tracker is asked: the uid of a suggestion (or a typed uid), else the uid a sheet knows for the name, else the name. */
export function trackerArgs(typed: string, people: readonly Person[], kingdom?: number): Record<string, string> | undefined {
  const value = typed.trim();
  if (!value) return undefined;
  if (UID.test(value)) return { uid: value };
  const key = fold(value);
  const known = people
    .filter((p) => p.uid && fold(p.name) === key && (!kingdom || p.kingdom === String(kingdom)))
    .sort((a, b) => Number(b.member) - Number(a.member))[0];
  if (known?.uid) return { uid: known.uid };
  return kingdom ? { name: value, kingdom: String(kingdom) } : { name: value };
}

/** True when the sheets' card is about this tracker player: the same name, and no other Kingdom. */
export function sameIntel(player: TrackerPlayer, card: CardAnswer | undefined): boolean {
  const p = card?.player;
  if (!p || fold(p.name) !== fold(player.name)) return false;
  return !p.kingdom || !player.kingdom || p.kingdom === player.kingdom;
}

/** The footer of a /tracker card: where the data comes from, and how to make it current. */
export function trackerFooter(player: TrackerPlayer): { text: string } {
  const source = [
    "Last Asylum Tracker",
    player.mapUpdated ? `this player last changed ${player.mapUpdated} server time` : "",
    player.quota?.remaining !== null && player.quota?.remaining !== undefined ? `${player.quota.remaining} requests left today` : "",
  ].filter(Boolean);
  return {
    text:
      `${source.join(" · ")}\n` +
      `Data old? Press Update Map on ${mapPage(player.kingdom)}, wait until it has finished, then press Update.`,
  };
}

/** Discord allows 6000 characters in the embeds of one message. */
const EMBED_BUDGET = 5900;

/**
 * The embeds of a /tracker card: the tracker's player card first, then what the sheets know (squads, reports,
 * screenshots) when their card is about the same player; the sheets' embeds that do not fit are left out.
 */
export function trackerEmbeds(player: TrackerPlayer, card: CardAnswer | undefined): APIEmbed[] {
  const head: APIEmbed = { ...playerEmbed(player), footer: trackerFooter(player) };
  const out = [head];
  let size = JSON.stringify(head).length;
  if (!card || !sameIntel(player, card)) return out;
  const intel = cardEmbeds({ ...card, matches: [] });
  for (const e of intel) {
    const n = JSON.stringify(e).length;
    if (out.length >= 10 || size + n > EMBED_BUDGET) break;
    out.push(e);
    size += n;
  }
  return out;
}

/** The buttons under a /tracker card: Update, and the Kingdom's map on the tracker's site. */
export function trackerButtons(player: TrackerPlayer): APIActionRowComponent<APIButtonComponent> {
  const kingdom = player.kingdom || OUR_KINGDOM;
  return {
    type: ComponentType.ActionRow,
    components: [
      { type: ComponentType.Button, style: ButtonStyle.Primary, label: "Update", custom_id: `${TRACKER_UPDATE}${player.uid}` },
      { type: ComponentType.Button, style: ButtonStyle.Link, label: `Kingdom #${kingdom} map`, url: mapPage(kingdom) },
    ],
  };
}

/** The uid in an Update button's custom id, or undefined when it is not one. */
export function updateUid(customId: string): string | undefined {
  if (!customId.startsWith(TRACKER_UPDATE)) return undefined;
  const uid = customId.slice(TRACKER_UPDATE.length);
  return UID.test(uid) ? uid : undefined;
}
