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
import { CARD_PAGES, cardPage, heroPool, PAGE_LABELS, pageAvailable, readCard, sideLabel, usualSquads, type CardAnswer, type CardPage, type CardPlayer } from "../cards/card.js";
import { cardId, moveUp, putHero, readCardId, squadOfHero, type Squads } from "../cards/squad-edit.js";
import type { CallSheet } from "../exports/exports.js";
import { fold } from "../members/members.js";
import { SheetError } from "../sheet/sheet.js";

/**
 * /player: the card opens on its overview, with a button for each of the other pages (Squads, Event Lineups,
 * Gear, Tech, Raven); the button of the page shown turns into Overview. Under the squads, Change squads opens a
 * private editor for the player themselves and R4/R5: squads one place up, or a hero swapped for another of the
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
const CACHE_MS = 5 * 60_000;
const cache = new Map<string, { card: CardAnswer; at: number }>();

/** Asks Alliance Statistics for a card (or takes it from the cache); the error text when it cannot. */
export async function fetchCard(query: string, d: Pick<PlayerCardDeps, "callSheet" | "log">, fresh = true): Promise<CardAnswer | string> {
  const hit = cache.get(fold(query));
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.card;
  try {
    const card = readCard(await d.callSheet("stats", "card", { query }));
    if (!card) {
      d.log("/player: Alliance Statistics sent a card Carlos cannot read.");
      return "The sheet sent an answer Carlos cannot read.";
    }
    if (card.player) cache.set(fold(card.player.name), { card, at: Date.now() });
    return card;
  } catch (e) {
    if (e instanceof SheetError && e.setup) d.log(`/player: ${e.message}`);
    return e instanceof SheetError ? e.message : "Something went wrong. Please try again.";
  }
}

type Row = ActionRowBuilder<ButtonBuilder> | ActionRowBuilder<StringSelectMenuBuilder>;

/** The buttons for the pages; the one of the page shown leads back to the overview. */
function pageRow(p: CardPlayer, page: CardPage): ActionRowBuilder<ButtonBuilder> {
  const pages: CardPage[] = ["squads", "lineups", "gear", "tech", "raven"];
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    pages.map((x) =>
      x === page
        ? new ButtonBuilder().setCustomId(cardId("page", p.name, "overview")).setLabel(PAGE_LABELS.overview).setStyle(ButtonStyle.Primary)
        : new ButtonBuilder()
            .setCustomId(cardId("page", p.name, x))
            .setLabel(PAGE_LABELS[x])
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(!pageAvailable(p, x)),
    ),
  );
}

/** A page of the card with its buttons, and the menu to switch to the other matches (only on the asker's copy). */
export function cardMessage(card: CardAnswer, page: CardPage, withMenu: boolean): { embeds: APIEmbed[]; components: Row[] } {
  const p = card.player;
  if (!p) return { embeds: [], components: [] };
  const components: Row[] = [pageRow(p, page)];
  if (page === "squads" && pageAvailable(p, "squads")) {
    components.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(cardId("edit", p.name)).setLabel("Change squads").setStyle(ButtonStyle.Secondary),
      ),
    );
  }
  const others = card.matches.filter((m) => m.name !== p.name).slice(0, 25);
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
  if (id.kind === "edit") return openEditor(interaction, id.player, d);
  await interaction.deferUpdate();
  const card = await fetchCard(id.player, d, false);
  if (typeof card === "string" || !card.player) {
    await interaction.editReply({ content: typeof card === "string" ? card : "That player is gone from the sheets.", embeds: [], components: [] });
    return;
  }
  if (!(await mayChange(interaction.user.id, card.player, d))) {
    await interaction.editReply({ content: notYours(card.player), embeds: [], components: [] });
    return;
  }
  const squads = usualSquads(card.player);
  if (id.kind === "back") {
    await interaction.editReply(editorMessage(card));
  } else if (id.kind === "pick" && interaction.isStringSelectMenu()) {
    await interaction.editReply(pickMessage(card, interaction.values[0] ?? ""));
  } else if (id.kind === "up") {
    const n = Number(id.arg);
    await save(interaction, card, moveUp(squads, n), `Saved: Squad ${n} is now Squad ${n - 1}.`, d);
  } else if (id.kind === "put" && interaction.isStringSelectMenu()) {
    const [s, pos] = id.arg.split(".").map(Number) as [number, number];
    const hero = interaction.values[0] ?? "";
    const was = squads[s - 1]?.[pos] ?? "?";
    await save(interaction, card, putHero(squads, s, pos, hero), `Saved: ${hero} is in Squad ${s} instead of ${was}.`, d);
  }
}

/**
 * A page button: the one who asked for the card turns the page in place; anyone else gets the page only for
 * themselves, so a shared card never changes under its asker.
 */
async function showPage(interaction: ButtonInteraction | StringSelectMenuInteraction, name: string, page: CardPage, d: PlayerCardDeps): Promise<void> {
  const own = interaction.message.interactionMetadata?.user.id === interaction.user.id || interaction.message.flags.has(MessageFlags.Ephemeral);
  if (own) await interaction.deferUpdate();
  else await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const card = await fetchCard(name, d, false);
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
  const card = await fetchCard(name, d, false);
  if (typeof card === "string" || !card.player) {
    await interaction.editReply(typeof card === "string" ? card : "That player is gone from the sheets.");
    return;
  }
  if (!(await mayChange(interaction.user.id, card.player, d))) {
    await interaction.editReply(notYours(card.player));
    return;
  }
  await interaction.editReply(editorMessage(card));
}

/** The squads with a button per squad to move it up, and a menu of their heroes to swap one. */
function editorMessage(card: CardAnswer, content?: string): { content: string; embeds: APIEmbed[]; components: Row[] } {
  const p = card.player!;
  const squads = usualSquads(p);
  const components: Row[] = [];
  if (squads.length > 1) {
    components.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        squads.slice(1).map((_, i) =>
          new ButtonBuilder().setCustomId(cardId("up", p.name, String(i + 2))).setLabel(`Squad ${i + 2} ↑`).setStyle(ButtonStyle.Secondary),
        ),
      ),
    );
  }
  const options = squads.flatMap((s, i) => s.map((h, j) => ({ label: `Squad ${i + 1} · ${h}`.slice(0, 100), value: `${i + 1}.${j}` }))).slice(0, 25);
  if (options.length) {
    components.push(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder().setCustomId(cardId("pick", p.name)).setPlaceholder("Swap a hero").addOptions(options),
      ),
    );
  }
  return {
    content: content ?? "Move a squad up, or pick a hero to swap for another. A change is saved at once and holds until a newer report shows that squad changed.",
    embeds: cardPage(card, "squads"),
    components,
  };
}

/** After a hero is picked: the menu of the heroes that can go in instead, those in no squad first. */
function pickMessage(card: CardAnswer, slot: string): { content: string; embeds: APIEmbed[]; components: Row[] } {
  const p = card.player!;
  const squads = usualSquads(p);
  const [s, pos] = slot.split(".").map(Number) as [number, number];
  const out = squads[s - 1]?.[pos];
  if (!out) return editorMessage(card, "That hero is no longer in the squad. Pick again.");
  const where = (h: string) => squadOfHero(squads, h);
  const pool = heroPool(p).filter((h) => h.hero.toLowerCase() !== out.toLowerCase());
  const options = [...pool.filter((h) => !where(h.hero)), ...pool.filter((h) => where(h.hero))].slice(0, 25).map((h) => ({
    label: h.hero.slice(0, 100),
    value: h.hero.slice(0, 100),
    description: [where(h.hero) ? `In Squad ${where(h.hero)}: swaps places with ${out}` : "In no squad", h.level !== undefined ? `Lv ${h.level}` : ""]
      .filter(Boolean)
      .join(" · ")
      .slice(0, 100),
  }));
  const components: Row[] = [];
  if (options.length) {
    components.push(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder().setCustomId(cardId("put", p.name, slot)).setPlaceholder(`In for ${out}`.slice(0, 150)).addOptions(options),
      ),
    );
  }
  components.push(
    new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(cardId("back", p.name)).setLabel("Back").setStyle(ButtonStyle.Secondary)),
  );
  return {
    content: options.length ? `Who goes in for **${out}** (Squad ${s})?` : `No other hero of ${p.name} is known yet: send a hero roster screenshot first.`,
    embeds: cardPage(card, "squads"),
    components,
  };
}

/** Stores the squads in the sheet, then shows the editor with the card as the sheet now has it. */
async function save(interaction: ButtonInteraction | StringSelectMenuInteraction, card: CardAnswer, squads: Squads, done: string, d: PlayerCardDeps): Promise<void> {
  const p = card.player!;
  const by = d.memberOf(interaction.user.id) ?? interaction.user.username;
  try {
    await d.callSheet("members", "squadFix", { player: p.name, kingdom: p.kingdom ?? "", alliance: p.alliance ?? "", member: p.member, squads, by });
  } catch (e) {
    if (e instanceof SheetError && e.setup) d.log(`Squad fix: ${e.message}`);
    await interaction.editReply(editorMessage(card, e instanceof SheetError ? e.message : "Something went wrong. Please try again."));
    return;
  }
  d.log(`Squads of ${p.name} set by ${interaction.user.id}.`);
  const fresh = await fetchCard(p.name, d, true);
  await interaction.editReply(editorMessage(typeof fresh === "string" || !fresh.player ? card : fresh, `${done} Press Squads on the card to see it there.`));
}
