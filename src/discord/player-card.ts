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
const CACHE_MS = 10 * 60_000;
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

/** The buttons for the pages; the one of the page shown leads back to the overview. */
function pageRow(p: CardPlayer, page: CardPage): ActionRowBuilder<ButtonBuilder> {
  const pages: CardPage[] = ["squads", "lineups", "gear", "tech", "raven"];
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    pages.map((x) =>
      x === page || (x === "gear" && page.startsWith("gear"))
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
  if (id.kind === "view" && interaction.isStringSelectMenu()) return showPage(interaction, id.player, (interaction.values[0] ?? "gear") as CardPage, d);
  if (id.kind === "edit") return openEditor(interaction, id.player, d);
  await busy(interaction);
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
  const value = interaction.isStringSelectMenu() ? (interaction.values[0] ?? "") : "";
  if (id.kind === "back") {
    await interaction.editReply(editorMessage(card, {}, "Nothing changed."));
  } else if (id.kind === "pick") {
    await interaction.editReply(editorMessage(card, { slot: value }));
  } else if (id.kind === "put") {
    await interaction.editReply(editorMessage(card, { slot: id.arg, hero: value }));
  } else if (id.kind === "up") {
    const n = Number(id.arg);
    await save(interaction, card, moveUp(squads, n), `Saved: Squad ${n} is now Squad ${n - 1}.`, d);
  } else if (id.kind === "swap") {
    const [slot = "", hero = ""] = id.arg.split("|");
    const [s, pos] = slot.split(".").map(Number) as [number, number];
    const was = squads[s - 1]?.[pos];
    if (!was || !hero) {
      await interaction.editReply(editorMessage(card, {}, "That hero is no longer in the squad. Pick again."));
      return;
    }
    const other = squadOfHero(squads, hero);
    const done = other ? `Saved: ${hero} and ${was} swapped places (Squad ${s} and Squad ${other}).` : `Saved: ${hero} is in Squad ${s} instead of ${was}.`;
    await save(interaction, card, putHero(squads, s, pos, hero), done, d);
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
  await interaction.editReply(editorMessage(card, {}));
}

/** What the editor has picked so far: the slot to take a hero out of ("<squad>.<pos>") and the hero to put in. */
interface Picked {
  readonly slot?: string;
  readonly hero?: string;
}

/**
 * The editor: a button per squad to move it up; then two menus side by side in time, "Take out" (the squads'
 * heroes) and "Put in" (the player's other heroes), each keeping what was picked; Swap saves, Cancel forgets
 * the picks. Nothing is saved before Swap or a ↑ button.
 */
export function editorMessage(card: CardAnswer, picked: Picked, content?: string): { content: string; embeds: APIEmbed[]; components: Row[] } {
  const p = card.player!;
  const squads = usualSquads(p);
  const [s, pos] = (picked.slot ?? "").split(".").map(Number) as [number, number];
  const out = picked.slot ? squads[s - 1]?.[pos] : undefined;
  const hero = out ? picked.hero : undefined;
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
  const takeOut = squads
    .flatMap((q, i) => q.map((h, j) => ({ label: `Squad ${i + 1} · ${h}`.slice(0, 100), value: `${i + 1}.${j}`, default: out !== undefined && `${i + 1}.${j}` === picked.slot })))
    .slice(0, 25);
  if (takeOut.length) {
    components.push(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder().setCustomId(cardId("pick", p.name)).setPlaceholder("1. Take out: pick a hero of a squad").addOptions(takeOut),
      ),
    );
  }
  const where = (h: string) => squadOfHero(squads, h);
  const pool = out ? heroPool(p).filter((h) => h.hero.toLowerCase() !== out.toLowerCase()) : [];
  const putIn = [...pool.filter((h) => !where(h.hero)), ...pool.filter((h) => where(h.hero))].slice(0, 25).map((h) => ({
    label: h.hero.slice(0, 100),
    value: h.hero.slice(0, 100),
    default: hero !== undefined && h.hero === hero,
    description: [where(h.hero) ? `In Squad ${where(h.hero)}: swaps places with ${out}` : "In no squad", h.level !== undefined ? `Lv ${h.level}` : ""]
      .filter(Boolean)
      .join(" · ")
      .slice(0, 100),
  }));
  components.push(
    new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(cardId("put", p.name, out ? picked.slot : ""))
        .setPlaceholder(out ? `2. Put in for ${out}`.slice(0, 150) : "2. Put in: pick the hero to take out first")
        .setDisabled(!putIn.length)
        .addOptions(putIn.length ? putIn : [{ label: "Pick the hero to take out first", value: "-" }]),
    ),
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(cardId("swap", p.name, out && hero ? `${picked.slot}|${hero}` : ""))
        .setLabel("Swap")
        .setStyle(ButtonStyle.Success)
        .setDisabled(!(out && hero)),
      new ButtonBuilder().setCustomId(cardId("back", p.name)).setLabel("Cancel").setStyle(ButtonStyle.Secondary),
    ),
  );
  const step = out && hero
    ? `**${out}** out, **${hero}** in (Squad ${s})${where(hero) ? `: ${out} goes to Squad ${where(hero)}` : ""}. Press **Swap** to save it, or **Cancel**.`
    : out
      ? `**${out}** out of Squad ${s}. Now pick who goes in.${putIn.length ? "" : ` No other hero of ${p.name} is known yet: send a hero roster screenshot first.`}`
      : "Pick a hero to take out, then the hero to put in, then press **Swap**. Or move a squad up with its ↑ button (saved at once).";
  return { content: content ? `${content}\n${step}` : step, embeds: cardPage(card, "squads"), components };
}

/** Stores the squads in the sheet, then shows the editor with the squads as the sheet now has them. */
async function save(interaction: ButtonInteraction | StringSelectMenuInteraction, card: CardAnswer, squads: Squads, done: string, d: PlayerCardDeps): Promise<void> {
  const p = card.player!;
  const by = d.memberOf(interaction.user.id) ?? interaction.user.username;
  await interaction.editReply({ content: "Saving…", components: [] });
  try {
    await d.callSheet("members", "squadFix", { player: p.name, kingdom: p.kingdom ?? "", alliance: p.alliance ?? "", member: p.member, squads, by });
  } catch (e) {
    d.log(`Squad fix for ${p.name} failed: ${String(e instanceof Error ? e.message : e)}`);
    await interaction.editReply(editorMessage(card, {}, `Not saved: ${e instanceof SheetError ? e.message : "something went wrong. Please try again."}`));
    return;
  }
  d.log(`Squads of ${p.name} set by ${interaction.user.id}.`);
  const fresh = await fetchCard(p.name, d, true);
  await interaction.editReply(editorMessage(typeof fresh === "string" || !fresh.player ? card : fresh, {}, `${done} The card shows it the next time Squads is pressed.`));
}
