import type { Client, Message, MessageCreateOptions } from "discord.js";

/** Pings everyone online who can see the channel. */
export const HERE = "@here";

/**
 * A sheet text to post after HERE: its own @everyone and @here would ping too (allowed mentions cannot tell them
 * apart), so a zero-width space keeps them as plain text.
 */
export function noPing(text: string): string {
  return text.replace(/@(everyone|here)/g, `@${String.fromCharCode(0x200b)}$1`);
}

/**
 * Posts in the announcement channel (ANNOUNCE_CHANNEL_ID): invitation cards, event announcements and votes go there
 * with `@here`; follow-ups like plans and readiness cards go there without it. Carlos needs the permission
 * "Mention @everyone, @here and All Roles" in that channel, or Discord drops the ping.
 */
export async function announce(client: Client, channelId: string, message: MessageCreateOptions, here: boolean): Promise<Message> {
  const channel = await client.channels.fetch(channelId);
  if (!channel?.isSendable()) throw new Error(`cannot post in channel ${channelId}`);
  const users = message.allowedMentions?.users ?? [];
  return channel.send({
    ...message,
    allowedMentions: here ? { parse: ["everyone"], users } : { users },
  });
}
