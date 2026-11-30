import { Events, type Client, type Interaction, type Message } from "discord.js";

/** Discord allows 2000 characters per message; the rest is room for the code block. */
const MAX_CHARS = 1900;
/** Lines kept while the channel is not reachable yet (start-up) or a send failed. */
const MAX_WAITING = 300;
/** Lines that come in within this time go out as one message, so a busy minute does not hit the rate limit. */
const BATCH_MS = 5_000;

type Send = (text: string) => Promise<void>;

/**
 * Carlos's activity log in the logs channel: every log line, batched into code blocks. Lines that come before the
 * channel is attached (start-up) wait and go out with the first batch; a failed send is written to the console only,
 * never logged again, so a broken channel cannot loop.
 */
export class LogChannel {
  private waiting: string[] = [];
  private send: Send | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private sending: Promise<void> = Promise.resolve();

  constructor(private readonly batchMs = BATCH_MS) {}

  push(line: string): void {
    this.waiting.push(line.length > MAX_CHARS ? `${line.slice(0, MAX_CHARS - 1)}…` : line);
    if (this.waiting.length > MAX_WAITING) this.waiting.splice(0, this.waiting.length - MAX_WAITING);
    this.schedule();
  }

  attach(send: Send): void {
    this.send = send;
    this.schedule();
  }

  /** Sends what is waiting now; resolves when it is sent. */
  flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    const send = this.send;
    if (!send || !this.waiting.length) return this.sending;
    const messages = pack(this.waiting.splice(0));
    this.sending = this.sending.then(async () => {
      for (const text of messages) {
        await send(text).catch((e: unknown) => console.error(`${new Date().toISOString()} Logs channel: ${String(e)}`));
      }
    });
    return this.sending;
  }

  private schedule(): void {
    if (this.timer || !this.send || !this.waiting.length) return;
    this.timer = setTimeout(() => void this.flush(), this.batchMs);
    this.timer.unref?.();
  }
}

/** Packs lines into as few code blocks as fit into a message each. */
export function pack(lines: readonly string[]): string[] {
  const messages: string[] = [];
  let current: string[] = [];
  let size = 0;
  for (const line of lines) {
    const clean = line.replaceAll("```", "'''");
    if (current.length && size + clean.length + 1 > MAX_CHARS) {
      messages.push(block(current));
      current = [];
      size = 0;
    }
    current.push(clean);
    size += clean.length + 1;
  }
  if (current.length) messages.push(block(current));
  return messages;
}

const block = (lines: readonly string[]) => `\`\`\`\n${lines.join("\n")}\n\`\`\``;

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
