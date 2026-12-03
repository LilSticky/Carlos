import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  StringSelectMenuBuilder,
  type APIEmbed,
  type ButtonInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import { CARD_PAGES, cardPage, heroPool, PAGE_LABELS, pageAvailable, readCard, sideLabel, skillsPage, skillsSquad, SQUAD_SLOTS, squadName, squadNames, squadNumbers, usualSquads, type CardAnswer, type CardPage, type CardPlayer } from "../cards/card.js";
import { cardId, moveSquad, putHero, readCardId, squadOfHero, type Squads } from "../cards/squad-edit.js";
import type { CallSheet } from "../exports/exports.js";
import { fold } from "../members/members.js";
import { SheetError } from "../sheet/sheet.js";

/**
 * /player: the card opens on its overview, with a button for each of the other pages (Squads, Event Lineups,
 * Gear, Skills, Tech, Raven); the button of the page shown turns into Overview. Skills shows one squad at a time,
 * picked from a menu. Under the squads, Change squads opens a
 * private editor for the player themselves and R4/R5, one squad at a time: its squad number (swapping with the squad that had it), or a hero swapped for another of the
 * player's heroes. The sheet stores that (Alliance Members, squadFix) and rebuilds the Squad Roster with it.
 */

export interface PlayerCardDeps {
  readonly callSheet: CallSheet;
  /** True when the Discord account is linked to an R4 or R5. */
  readonly isOfficer: (discordId: string) => Promise<boolean>;
  /** The member a Discord account is linked to (/iam), or undefined. */
  readonly memberOf: (discordId: string) => string | undefined;
  readonly log: (line: string) => void;
}

/** The menu under a card to switch to another match. */
export const CARD_MENU = "card";
const NO_PINGS = { parse: [] as never[] };

/** Cards asked for in the last minutes: a page button shows the same card without asking the sheet again. */
const CACHE_MS = 10 * 60_000;
const cache = new Map<string, { card: CardAnswer; at: number }>();

/** Asks Alliance Statistics for a card (or takes it from the cache); the error text when it cannot. */
export async function fetchCard(
  query: string,
  d: Pick<PlayerCardDeps, "callSheet" | "log">,
  fresh = true,
  /** The Discord account that sees the card privately: the web-app adds the intel parts only for its own player or an officer. */
  asker?: string,
): Promise<CardAnswer | string> {
  const key = `${fold(query)}|${asker ?? ""}`;
  const hit = cache.get(key);
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.card;
  try {
    const card = readCard(await d.callSheet("stats", "card", asker ? { query, asker } : { query }));
    if (!card) {
      d.log("/player: Alliance Statistics sent a card Carlos cannot read.");
      return "The sheet sent an answer Carlos cannot read.";
    }
    if (card.player) cache.set(`${fold(card.player.name)}|${asker ?? ""}`, { card, at: Date.now() });
    return card;
  } catch (e) {
    if (e instanceof SheetError && e.setup) d.log(`/player: ${e.message}`);
    return e instanceof SheetError ? e.message : "Something went wrong. Please try again.";
  }
}

type Row = ActionRowBuilder<ButtonBuilder> | ActionRowBuilder<StringSelectMenuBuilder>;

/**
 * Right after a press: every button and menu of the message greyed out, the pressed button saying "Loading…",
 * so nobody presses twice while the sheet answers. The answer then replaces the message.
 */
async function busy(interaction: ButtonInteraction | StringSelectMenuInteraction): Promise<void> {
  const rows = interaction.message.components.map((row) => {
    const json = row.toJSON() as { type: number; components?: Record<string, unknown>[] };
    return {
      ...json,
      components: (json.components ?? []).map((c) => ({
        ...c,
        disabled: true,
        ...(c["type"] === 2 && c["custom_id"] === interaction.customId ? { label: "Loading…" } : {}),
        ...(c["type"] === 3 ? { placeholder: "Loading…" } : {}),
      })),
    };
  });
  await interaction.update({ components: rows as never });
}

/** The buttons for the pages, three per row; the one of the page shown leads back to the overview. */
function pageRows(p: CardPlayer, page: CardPage): ActionRowBuilder<ButtonBuilder>[] {
  const pages: CardPage[] = ["squads", "lineups", "gear", "skills", "tech", "raven"];
  const same = (x: CardPage) => x === page || (x === "gear" && page.startsWith("gear")) || (x === "skills" && skillsSquad(page) > 0);
  const buttons = pages.map((x) =>
    same(x)
      ? new ButtonBuilder().setCustomId(cardId("page", p.name, "overview")).setLabel(PAGE_LABELS.overview).setStyle(ButtonStyle.Primary)
      : new ButtonBuilder()
          .setCustomId(cardId("page", p.name, x))
          .setLabel(PAGE_LABELS[x])
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(!pageAvailable(p, x)),
  );
  return [buttons.slice(0, 3), buttons.slice(3)].map((b) => new ActionRowBuilder<ButtonBuilder>().addComponents(b));
}

/** A page of the card with its buttons, and the menu to switch to the other matches (only on the asker's copy). */
export function cardMessage(card: CardAnswer, page: CardPage, withMenu: boolean): { embeds: APIEmbed[]; components: Row[] } {
  const p = card.player;
  if (!p) return { embeds: [], components: [] };
  const components: Row[] = [...pageRows(p, page)];
  const names = squadNames(p);
  if (skillsSquad(page) > 0 && names.length > 1) {
    const shown = Math.min(skillsSquad(page), names.length);
    const squads = usualSquads(p);
    components.push(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(cardId("view", p.name))
          .setPlaceholder("Show the skills of another squad")
          .addOptions(
            names.slice(0, SQUAD_SLOTS).map((name, i) => ({
              label: name.slice(0, 100),
              value: skillsPage(i + 1),
              description: (squads[i] ?? []).join(", ").slice(0, 100) || "No heroes",
              default: i + 1 === shown,
            })),
          ),
      ),
    );
  }
  if (page.startsWith("gear") && pageAvailable(p, "gearPvp")) {
    const views: CardPage[] = ["gear", "gearPvp", "gearPve"];
    const what: Record<string, string> = { gear: "What each hero wears now", gearPvp: "Best spread against players", gearPve: "Best spread against monsters" };
    components.push(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(cardId("view", p.name))
          .setPlaceholder("Optimize gear for PvP or PvE")
          .addOptions(views.map((v) => ({ label: v === "gear" ? "Worn now" : PAGE_LABELS[v], value: v, description: what[v]!, default: v === page }))),
      ),
    );
  }
  if (page === "squads" && pageAvailable(p, "squads")) {
    components.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(cardId("edit", p.name)).setLabel("Change squads").setStyle(ButtonStyle.Secondary),
      ),
    );
  }
  // one option per name: Discord refuses a menu with two equal values (the same name seen in two Kingdoms)
  const others = card.matches
    .filter((m) => m.name !== p.name)
    .filter((m, i, all) => all.findIndex((o) => o.name.slice(0, 100) === m.name.slice(0, 100)) === i)
    .slice(0, 25);
  if (withMenu && others.length) {
    components.push(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(CARD_MENU)
          .setPlaceholder(`${others.length} more found: show another`)
          .addOptions(others.map((m) => ({ label: m.name.slice(0, 100), value: m.name.slice(0, 100), description: sideLabel(m).slice(0, 100) }))),
      ),
    );
  }
  return { embeds: cardPage(card, page), components };
}

/** True for the ids of the card's page buttons and of the squad editor. */
export function isPlayerCardComponent(customId: string): boolean {
  return readCardId(customId) !== undefined;
}

/** A page button, or a step of the squad editor. */
export async function playerCardComponent(interaction: ButtonInteraction | StringSelectMenuInteraction, d: PlayerCardDeps): Promise<void> {
  const id = readCardId(interaction.customId);
  if (!id) return;
  if (id.kind === "page") return showPage(interaction, id.player, id.arg as CardPage, d);
  if (id.kind === "view" && interaction.isStringSelectMenu()) return showPage(interaction, id.player, (interaction.values[0] ?? "gear") as CardPage, d);
  if (id.kind === "edit") return openEditor(interaction, id.player, d);
  await busy(interaction);
  // the squad editor is always private to the one who pressed it, so it carries their intel parts
  const card = await fetchCard(id.player, d, false, interaction.user.id);
  if (typeof card === "string" || !card.player) {
    await interaction.editReply({ content: typeof card === "string" ? card : "That player is gone from the sheets.", embeds: [], components: [] });
    return;
  }
  if (!(await mayChange(interaction.user.id, card.player, d))) {
    await interaction.editReply({ content: notYours(card.player), embeds: [], components: [] });
    return;
  }
  const squads = usualSquads(card.player);
  const nos = squadNumbers(card.player);
  const nameOf = (i: number, n = nos) => squadName(n[i] ?? 0, squads[i] ?? []);
  const value = interaction.isStringSelectMenu() ? (interaction.values[0] ?? "") : "";
  // the squad the editor shows: from the id of the button or menu, else from the hero slot picked
  const shownOf = (slot: string) => Number(slot.split(".")[0]) || 1;
  if (id.kind === "back") {
    await interaction.editReply(editorMessage(card, { shown: Number(id.arg) || 1 }, "Nothing changed."));
  } else if (id.kind === "show") {
    await interaction.editReply(editorMessage(card, { shown: Number(id.arg) || 1 }));
  } else if (id.kind === "pick") {
    await interaction.editReply(editorMessage(card, { shown: shownOf(value), slot: value }));
  } else if (id.kind === "put") {
    await interaction.editReply(editorMessage(card, { shown: shownOf(id.arg), slot: id.arg, hero: value }));
  } else if (id.kind === "squadTo") {
    await interaction.editReply(editorMessage(card, { shown: Number(id.arg) || 1, to: value }));
  } else if (id.kind === "order") {
    const [i, slot] = id.arg.split("|").map(Number) as [number, number];
    if (!(i >= 1 && i <= squads.length && slot >= 1 && slot <= SQUAD_SLOTS)) {
      await interaction.editReply(editorMessage(card, {}, "That squad is no longer there. Pick again."));
      return;
    }
    const other = nos.findIndex((n, j) => j !== i - 1 && n === slot);
    const after = moveSquad(nos, i - 1, slot);
    const done = other >= 0
      ? `Saved: ${nameOf(i - 1)} is now Squad ${slot}, and ${nameOf(other)} is now ${nameOf(other, after)}.`
      : `Saved: ${nameOf(i - 1)} is now Squad ${slot}.`;
    await save(interaction, card, squads, after, squads[i - 1] ?? [], done, d);
  } else if (id.kind === "swap") {
    const [slot = "", hero = ""] = id.arg.split("|");
    const [s, pos] = slot.split(".").map(Number) as [number, number];
    const was = squads[s - 1]?.[pos];
    if (!was || !hero) {
      await interaction.editReply(editorMessage(card, { shown: s }, "That hero is no longer in the squad. Pick again."));
      return;
    }
    const other = squadOfHero(squads, hero);
    const done = other
      ? `Saved: ${hero} and ${was} swapped places (${nameOf(s - 1)} and ${nameOf(other - 1)}).`
      : `Saved: ${hero} is in ${nameOf(s - 1)} instead of ${was}.`;
    const after = putHero(squads, s, pos, hero);
    await save(interaction, card, after, nos, after[s - 1] ?? [], done, d);
  }
}

/**
 * A page button: the one who asked for the card turns the page in place; anyone else gets the page only for
 * themselves, so a shared card never changes under its asker.
 */
async function showPage(interaction: ButtonInteraction | StringSelectMenuInteraction, name: string, page: CardPage, d: PlayerCardDeps): Promise<void> {
  const own = interaction.message.interactionMetadata?.user.id === interaction.user.id || interaction.message.flags.has(MessageFlags.Ephemeral);
  if (own) await busy(interaction);
  else await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const card = await fetchCard(name, d, false, pageAsker(interaction, own));
  if (typeof card === "string" || !card.player) {
    const content = typeof card === "string" ? card : "That player is gone from the sheets.";
    if (own) await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
    else await interaction.editReply(content);
    return;
  }
  // the menu of other matches stays on the asker's own card, not on private copies
  const withMenu = own && !interaction.message.flags.has(MessageFlags.Ephemeral);
  const known = (CARD_PAGES as readonly string[]).includes(page) ? page : "overview";
  await interaction.editReply({ ...cardMessage(card, known, withMenu), allowedMentions: NO_PINGS });
}

/**
 * Who a page is fetched for: the presser, since the page is private to them (their own private card, or a private
 * copy of someone else's); none for the asker's old public card, which must not show intel to the channel.
 */
export function pageAsker(interaction: { user: { id: string }; message: { flags: { has(f: MessageFlags): boolean } } }, own: boolean): string | undefined {
  return own && !interaction.message.flags.has(MessageFlags.Ephemeral) ? undefined : interaction.user.id;
}

/** The player themselves (linked with /iam) and R4/R5 may change a member's squads; R4/R5 those of anyone. */
async function mayChange(discordId: string, p: CardPlayer, d: PlayerCardDeps): Promise<boolean> {
  const me = d.memberOf(discordId);
  if (p.member && me && fold(me) === fold(p.name)) return true;
  return d.isOfficer(discordId).catch(() => false);
}

const notYours = (p: CardPlayer) =>
  p.member ? `Only ${p.name} (linked with /iam) or an R4/R5 can change these squads.` : "Only an R4 or R5 can change the squads of another alliance's player.";

/** Change squads: the editor, only for the one who pressed it. */
async function openEditor(interaction: ButtonInteraction | StringSelectMenuInteraction, name: string, d: PlayerCardDeps): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const card = await fetchCard(name, d, false, interaction.user.id);
  if (typeof card === "string" || !card.player) {
    await interaction.editReply(typeof card === "string" ? card : "That player is gone from the sheets.");
    return;
  }
  if (!(await mayChange(interaction.user.id, card.player, d))) {
    await interaction.editReply(notYours(card.player));
    return;
  }
  await interaction.editReply(editorMessage(card, {}));
}

/**
 * What the editor shows and has picked so far: the squad shown (its place in the list, 1-based); the slot to take
 * a hero out of ("<squad>.<pos>") and the hero to put in, or the squad number the shown squad moves to.
 */
interface Picked {
  readonly shown?: number;
  readonly slot?: string;
  readonly hero?: string;
  readonly to?: string;
}

/**
 * The editor shows one squad at a time: a button per squad switches to it. Under it the squad number menu (1 to 4;
 * a squad that has that number swaps with it), then "Take out" (a hero of the shown squad) and "Put in" (the
 * player's other heroes), each keeping what was picked; Save stores what is picked, Cancel forgets the picks.
 * The game numbers the squads itself, and the fourth is often the second strongest, so the number is the
 * player's to set ("Squad ?" until a screen or the player shows it).
 */
export function editorMessage(card: CardAnswer, picked: Picked, content?: string): { content: string; embeds: APIEmbed[]; components: Row[] } {
  const p = card.player!;
  const squads = usualSquads(p);
  const nos = squadNumbers(p);
  const nameOf = (i: number) => squadName(nos[i] ?? 0, squads[i] ?? []);
  const shown = picked.shown && picked.shown >= 1 && picked.shown <= squads.length ? picked.shown : 1;
  const [s, pos] = (picked.slot ?? "").split(".").map(Number) as [number, number];
  const out = picked.slot && s === shown ? squads[s - 1]?.[pos] : undefined;
  const hero = out ? picked.hero : undefined;
  const now = nos[shown - 1] ?? 0;
  const to = !out && Number(picked.to) >= 1 && Number(picked.to) <= SQUAD_SLOTS && Number(picked.to) !== now ? Number(picked.to) : 0;
  const holder = (slot: number) => nos.findIndex((n, j) => j !== shown - 1 && n === slot);
  const heroesOf = (i: number) => (squads[i] ?? []).join(", ").slice(0, 100) || "No heroes";
  const components: Row[] = [];
  if (squads.length > 1) {
    components.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        squads.slice(0, 5).map((_, i) =>
          new ButtonBuilder()
            .setCustomId(cardId("show", p.name, String(i + 1)))
            .setLabel(nameOf(i).slice(0, 80))
            .setStyle(i + 1 === shown ? ButtonStyle.Primary : ButtonStyle.Secondary),
        ),
      ),
    );
  }
  if (squads.length) {
    components.push(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(cardId("squadTo", p.name, String(shown)))
          .setPlaceholder(`Squad number: ${now ? `now ${now}` : "not known yet"}`)
          .addOptions(
            Array.from({ length: SQUAD_SLOTS }, (_, k) => k + 1).map((n) => {
              const j = holder(n);
              return {
                label: `Squad ${n}`,
                value: String(n),
                description: (n === now ? "Its number now" : j >= 0 ? `Swaps with ${nameOf(j)}: ${heroesOf(j)}` : "No squad there yet").slice(0, 100),
                default: n === (to || now),
              };
            }),
          ),
      ),
    );
  }
  const takeOut = (squads[shown - 1] ?? []).map((h, j) => ({ label: h.slice(0, 100), value: `${shown}.${j}`, default: out !== undefined && `${shown}.${j}` === picked.slot }));
  if (takeOut.length) {
    components.push(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder().setCustomId(cardId("pick", p.name)).setPlaceholder("Take out: pick a hero of this squad").addOptions(takeOut),
      ),
    );
  }
  const where = (h: string) => squadOfHero(squads, h);
  const pool = out ? heroPool(p).filter((h) => h.hero.toLowerCase() !== out.toLowerCase()) : [];
  const putIn = [...pool.filter((h) => !where(h.hero)), ...pool.filter((h) => where(h.hero))].slice(0, 25).map((h) => ({
    label: h.hero.slice(0, 100),
    value: h.hero.slice(0, 100),
    default: hero !== undefined && h.hero === hero,
    description: [where(h.hero) ? `In ${nameOf(where(h.hero) - 1)}: swaps places with ${out}` : "In no squad", h.level !== undefined ? `Lv ${h.level}` : ""]
      .filter(Boolean)
      .join(" · ")
      .slice(0, 100),
  }));
  components.push(
    new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(cardId("put", p.name, out ? picked.slot : ""))
        .setPlaceholder(out ? `Put in for ${out}`.slice(0, 150) : "Put in: pick the hero to take out first")
        .setDisabled(!putIn.length)
        .addOptions(putIn.length ? putIn : [{ label: "Pick the hero to take out first", value: "-" }]),
    ),
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(to ? cardId("order", p.name, `${shown}|${to}`) : cardId("swap", p.name, out && hero ? `${picked.slot}|${hero}` : ""))
        .setLabel("Save")
        .setStyle(ButtonStyle.Success)
        .setDisabled(!(to || (out && hero))),
      new ButtonBuilder().setCustomId(cardId("back", p.name, String(shown))).setLabel("Cancel").setStyle(ButtonStyle.Secondary),
    ),
  );
  const step = to
    ? `**${nameOf(shown - 1)}** becomes **Squad ${to}**${holder(to) >= 0 ? `; ${nameOf(holder(to))} takes its place (${now ? `Squad ${now}` : "Squad ?"})` : ""}. Press **Save** to store it, or **Cancel**.`
    : out && hero
      ? `**${out}** out, **${hero}** in${where(hero) ? `: ${out} goes to ${nameOf(where(hero) - 1)}` : ""}. Press **Save** to store it, or **Cancel**.`
      : out
        ? `**${out}** out of ${nameOf(shown - 1)}. Now pick who goes in.${putIn.length ? "" : ` No other hero of ${p.name} is known yet: send a hero roster screenshot first.`}`
        : `**${nameOf(shown - 1)}**: pick its number in the game, or a hero to take out and one to put in, then press **Save**.` +
          (now ? "" : " **Squad ?** means nobody has shown its number yet.");
  // the squads page, cut to the squad shown (its usual squads come first, in the order of usualSquads)
  const embeds = cardPage(card, "squads").map((e, k) =>
    k === 0 && e.fields?.length ? { ...e, title: `${p.name} · ${nameOf(shown - 1)}`, fields: e.fields.slice(shown - 1, shown) } : e,
  );
  return { content: content ? `${content}\n${step}` : step, embeds, components };
}

/**
 * Stores the squads with their numbers (`nos`, 0 while not known) in the sheet, then shows the editor again on
 * the squad that was changed (`focus`: its heroes, wherever the sheet now puts it).
 */
async function save(
  interaction: ButtonInteraction | StringSelectMenuInteraction,
  card: CardAnswer,
  squads: Squads,
  nos: readonly number[],
  focus: readonly string[],
  done: string,
  d: PlayerCardDeps,
): Promise<void> {
  const p = card.player!;
  const by = d.memberOf(interaction.user.id) ?? interaction.user.username;
  const slots = squads.map((heroes, i) => ({ squad: nos[i] ?? 0, heroes }));
  const key = (h: readonly string[]) => h.map((x) => x.toLowerCase()).sort().join("+");
  await interaction.editReply({ content: "Saving…", components: [] });
  try {
    await d.callSheet("members", "squadFix", { player: p.name, kingdom: p.kingdom ?? "", alliance: p.alliance ?? "", member: p.member, slots, by });
  } catch (e) {
    d.log(`Squad fix for ${p.name} failed: ${String(e instanceof Error ? e.message : e)}`);
    await interaction.editReply(editorMessage(card, {}, `Not saved: ${e instanceof SheetError ? e.message : "something went wrong. Please try again."}`));
    return;
  }
  d.log(`Squads of ${p.name} set by ${interaction.user.id}.`);
  const fresh = await fetchCard(p.name, d, true, interaction.user.id);
  const next = typeof fresh === "string" || !fresh.player ? card : fresh;
  const shown = usualSquads(next.player!).findIndex((h) => key(h) === key(focus)) + 1;
  await interaction.editReply(editorMessage(next, { shown: shown || 1 }, `${done} The card shows it the next time Squads is pressed.`));
}
