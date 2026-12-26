import type { ButtonInteraction, GuildMember } from "discord.js";
import { expect, it, vi } from "vitest";
import { closeWelcome, nameForm, welcome } from "./onboarding.js";

function join(member?: string, sendable = true) {
  const send = vi.fn(async (_m: { content: string; components?: unknown[] }) => ({}));
  const fetch = vi.fn(async () => (sendable ? { isSendable: () => true, send } : null));
  const m = { id: "9", user: { bot: false, username: "alpha" }, guild: { systemChannelId: "77" }, client: { channels: { fetch } } } as unknown as GuildMember;
  const giveRole = vi.fn(async () => (member ? "R4" : "Guest"));
  return { m, send, fetch, d: { giveRole, memberOf: () => member, log: vi.fn() } };
}

it("makes a newcomer a Guest and posts the two buttons", async () => {
  const j = join();
  await welcome(j.m, j.d);
  expect(j.d.giveRole).toHaveBeenCalledWith("9");
  expect(j.fetch).toHaveBeenCalledWith("77");
  expect(j.send.mock.calls[0]![0].content).toContain("<@9>");
  expect(JSON.stringify(j.send.mock.calls[0]![0])).toMatch(/onboard-link:9.*onboard-guest:9/);
});

it("greets someone linked already without buttons, in the channel from the settings", async () => {
  const j = join("Alpha");
  await welcome(j.m, { ...j.d, channelId: "88" });
  expect(j.fetch).toHaveBeenCalledWith("88");
  expect(j.send.mock.calls[0]![0].content).toContain("**Alpha** and have the R4 role");
  expect(j.send.mock.calls[0]![0].components).toBeUndefined();
});

it("still gives the role when there is no channel to post in", async () => {
  const j = join(undefined, false);
  await welcome(j.m, j.d);
  expect(j.d.giveRole).toHaveBeenCalled();
  expect(j.d.log.mock.calls[0]![0]).toContain("WELCOME_CHANNEL_ID");
});

it("takes the buttons away only for the newcomer they are for", async () => {
  const edit = vi.fn(async () => ({}));
  const press = (userId: string) => ({ customId: "onboard-guest:9", user: { id: userId }, message: { edit } }) as unknown as ButtonInteraction;
  await closeWelcome(press("8"));
  expect(edit).not.toHaveBeenCalled();
  await closeWelcome(press("9"));
  expect(edit).toHaveBeenCalledWith({ components: [] });
});

it("builds a form Discord accepts", () => {
  expect(nameForm().toJSON().components).toHaveLength(1);
});
