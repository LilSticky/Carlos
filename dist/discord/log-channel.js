import { Events } from "discord.js";
/** Discord allows 2000 characters per message; the rest is room for the code block. */
const MAX_CHARS = 1900;
/** Lines kept while the channel is not reachable yet (start-up) or a send failed. */
const MAX_WAITING = 300;
/** Lines that come in within this time go out as one message, so a busy minute does not hit the rate limit. */
const BATCH_MS = 5_000;
/**
 * Carlos's activity log in the logs channel: every log line, batched into code blocks. Lines that come before the
 * channel is attached (start-up) wait and go out with the first batch; a failed send is written to the console only,
 * never logged again, so a broken channel cannot loop.
 */
export class LogChannel {
    batchMs;
    waiting = [];
    send;
    timer;
    sending = Promise.resolve();
    constructor(batchMs = BATCH_MS) {
        this.batchMs = batchMs;
    }
    push(line) {
        this.waiting.push(line.length > MAX_CHARS ? `${line.slice(0, MAX_CHARS - 1)}…` : line);
        if (this.waiting.length > MAX_WAITING)
            this.waiting.splice(0, this.waiting.length - MAX_WAITING);
        this.schedule();
    }
    attach(send) {
        this.send = send;
        this.schedule();
    }
    /** Sends what is waiting now; resolves when it is sent. */
    flush() {
        if (this.timer)
            clearTimeout(this.timer);
        this.timer = undefined;
        const send = this.send;
        if (!send || !this.waiting.length)
            return this.sending;
        const messages = pack(this.waiting.splice(0));
        this.sending = this.sending.then(async () => {
            for (const text of messages) {
                await send(text).catch((e) => console.error(`${new Date().toISOString()} Logs channel: ${String(e)}`));
            }
        });
        return this.sending;
    }
    schedule() {
        if (this.timer || !this.send || !this.waiting.length)
            return;
        this.timer = setTimeout(() => void this.flush(), this.batchMs);
        this.timer.unref?.();
    }
}
/** Packs lines into as few code blocks as fit into a message each. */
export function pack(lines) {
    const messages = [];
    let current = [];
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
    if (current.length)
        messages.push(block(current));
    return messages;
}
const block = (lines) => `\`\`\`\n${lines.join("\n")}\n\`\`\``;
/** One line per thing a member does with Carlos: a command, a button, a menu choice, a form. */
export function describeInteraction(i) {
    const who = `${i.user.username} (${i.user.id})`;
    if (i.isChatInputCommand()) {
        const sub = [i.options.getSubcommandGroup(false), i.options.getSubcommand(false)].filter(Boolean).join(" ");
        const options = flatOptions(i.options.data)
            .map((o) => `${o.name}=${o.value}`)
            .join(" ");
        return `${who}: /${[i.commandName, sub, options].filter(Boolean).join(" ")}`;
    }
    if (i.isButton())
        return `${who}: button ${i.customId}`;
    if (i.isAnySelectMenu())
        return `${who}: menu ${i.customId} -> ${i.values.join(", ")}`;
    if (i.isModalSubmit())
        return `${who}: form ${i.customId}`;
    if (i.isContextMenuCommand())
        return `${who}: ${i.commandName}`;
    return undefined;
}
function flatOptions(data) {
    return data.flatMap((o) => (o.options ? flatOptions(o.options) : o.value === undefined ? [] : [{ name: o.name, value: o.value }]));
}
/** A line for each post with attachments in the upload channel. */
export function describeUpload(message) {
    const n = message.attachments.size;
    return `${message.author.username} (${message.author.id}): ${n} file${n === 1 ? "" : "s"} in the upload channel`;
}
/** Attaches the logs channel to the client and logs every interaction and upload. */
export async function watchActivity(client, d) {
    client.on(Events.InteractionCreate, (interaction) => {
        if (interaction.guildId && interaction.guildId !== d.guildId)
            return;
        const line = describeInteraction(interaction);
        if (line)
            d.log(line);
    });
    client.on(Events.MessageCreate, (message) => {
        if (message.author.bot || message.guildId !== d.guildId || message.channelId !== d.uploadChannelId)
            return;
        if (message.attachments.size)
            d.log(describeUpload(message));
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
//# sourceMappingURL=log-channel.js.map