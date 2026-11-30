import { Events, type Client, type Interaction, type Message } from "discord.js";

/** Discord allows 2000 characters per message; the rest is room for the header and the code block. */
const MAX_CHARS = 1850;
/** Different lines kept per summary; more only raise the count of the last one. */
const MAX_LINES = 500;
/** At most one message per this time: the first event starts the clock, everything until then is summed up. */
const SUMMARY_MS = 10 * 60_000;

type Send = (text: string) => Promise<void>;

/** One kind of event in a summary: the line, when it first and last happened, how often. */
export interface Happening {
  readonly line: string;
  readonly first: Date;
  last: Date;
  count: number;
}

/**
 * Carlos's activity log in the logs channel. Events are debounced: the first one starts a 10-minute window, and
 * everything that happens in it goes out as ONE message, the same line repeated counted once with ×n. Lines that
 * come before the channel is attached (start-up) wait for the first summary; a failed send is written to the console
 * only, never logged again, so a broken channel cannot loop.
 */
export class LogChannel {
  private waiting = new Map<string, Happening>();
  private send: Send | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private sending: Promise<void> = Promise.resolve();

  constructor(
    private readonly windowMs = SUMMARY_MS,
    private readonly now: () => Date = () => new Date(),
  ) {}

  push(line: string): void {
    const at = this.now();
    const known = this.waiting.get(line);
    if (known) {
      known.count++;
      known.last = at;
    } else if (this.waiting.size < MAX_LINES || line === "other events") {
      this.waiting.set(line, { line, first: at, last: at, count: 1 });
    } else {
      this.push("other events");
      return;
    }
    this.schedule();
  }

  attach(send: Send): void {
    this.send = send;
    this.schedule();
  }

  /** Sends the summary of what is waiting now (on shutdown); resolves when it is sent. */
  flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    const send = this.send;
    if (!send || !this.waiting.size) return this.sending;
    const text = summary([...this.waiting.values()]);
    this.waiting = new Map();
    this.sending = this.sending.then(() =>
      send(text).catch((e: unknown) => console.error(`${new Date().toISOString()} Logs channel: ${String(e)}`)),
    );
    return this.sending;
  }

  private schedule(): void {
    if (this.timer || !this.send || !this.waiting.size) return;
    this.timer = setTimeout(() => void this.flush(), this.windowMs);
    this.timer.unref?.();
  }
}

const hhmm = (d: Date) => d.toISOString().slice(11, 16);

/**
 * One message for a window: a header with the time span and the number of events, then each kind of event once,
 * in the order it first happened, with its time and ×n. What does not fit is counted at the end.
 */
export function summary(happenings: readonly Happening[]): string {
  const total = happenings.reduce((n, h) => n + h.count, 0);
  const from = happenings.reduce((a, h) => (h.first < a ? h.first : a), happenings[0]!.first);
  const to = happenings.reduce((a, h) => (h.last > a ? h.last : a), happenings[0]!.last);
  const header = `**${hhmm(from)}–${hhmm(to)} UTC** · ${total} event${total === 1 ? "" : "s"}`;
  const lines: string[] = [];
  let size = 0;
  let left = 0;
  for (const h of happenings) {
    const when = h.count > 1 && hhmm(h.first) !== hhmm(h.last) ? `${hhmm(h.first)}–${hhmm(h.last)}` : hhmm(h.first);
    let line = `${when} ${h.line.replaceAll("```", "'''")}${h.count > 1 ? ` (×${h.count})` : ""}`;
    if (line.length > 300) line = `${line.slice(0, 299)}…`;
    if (left || size + line.length + 1 > MAX_CHARS) {
      left += h.count;
      continue;
    }
    lines.push(line);
    size += line.length + 1;
  }
  if (left) lines.push(`… and ${left} more`);
  return `${header}\n\`\`\`\n${lines.join("\n")}\n\`\`\``;
}

/** One line per thing a member does with Carlos: a command, a button, a menu choice, a form. */
export function describeInteraction(i: Interaction): string | undefined {
  const who = `${i.user.username} (${i.user.id})`;
  if (i.isChatInputCommand()) {
    const sub = [i.options.getSubcommandGroup(false), i.options.getSubcommand(false)].filter(Boolean).join(" ");
    const options = flatOptions(i.options.data)
      .map((o) => `${o.name}=${o.value}`)
      .join(" ");
    return `${who}: /${[i.commandName, sub, options].filter(Boolean).join(" ")}`;
  }
  if (i.isButton()) return `${who}: button ${i.customId}`;
  if (i.isAnySelectMenu()) return `${who}: menu ${i.customId} -> ${i.values.join(", ")}`;
  if (i.isModalSubmit()) return `${who}: form ${i.customId}`;
  if (i.isContextMenuCommand()) return `${who}: ${i.commandName}`;
  return undefined;
}

interface OptionData {
  readonly name: string;
  readonly value?: string | number | boolean | undefined;
  readonly options?: readonly OptionData[] | undefined;
}

function flatOptions(data: readonly OptionData[]): { name: string; value: string | number | boolean }[] {
  return data.flatMap((o) => (o.options ? flatOptions(o.options) : o.value === undefined ? [] : [{ name: o.name, value: o.value }]));
}

/** A line for each post with attachments in the upload channel. */
export function describeUpload(message: Message): string {
  const n = message.attachments.size;
  return `${message.author.username} (${message.author.id}): ${n} file${n === 1 ? "" : "s"} in the upload channel`;
}

export interface ActivityDeps {
  readonly guildId: string;
  readonly uploadChannelId: string;
  readonly channelId: string;
  readonly channel: LogChannel;
  readonly log: (line: string) => void;
}

/** Attaches the logs channel to the client and logs every interaction and upload. */
export async function watchActivity(client: Client, d: ActivityDeps): Promise<void> {
  client.on(Events.InteractionCreate, (interaction) => {
    if (interaction.guildId && interaction.guildId !== d.guildId) return;
    const line = describeInteraction(interaction);
    if (line) d.log(line);
  });
  client.on(Events.MessageCreate, (message) => {
    if (message.author.bot || message.guildId !== d.guildId || message.channelId !== d.uploadChannelId) return;
    if (message.attachments.size) d.log(describeUpload(message));
  });
  const channel = await client.channels.fetch(d.channelId).catch(() => null);
  if (!channel?.isSendable()) {
    d.log(`Logs channel ${d.channelId} not found or Carlos may not post there; logging to the console only.`);
    return;
  }
  d.channel.attach(async (text) => {
    await channel.send({ content: text, allowedMentions: { parse: [] } });
  });
}
