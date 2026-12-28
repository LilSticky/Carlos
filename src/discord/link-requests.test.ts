import type { ButtonInteraction, Client } from "discord.js";
import { describe, expect, it, vi } from "vitest";
import type { IamOutcome } from "../members/iam.js";
import { openMemoryDatabase } from "../storage/link-store.js";
import { LinkRequestStore } from "../storage/link-request-store.js";
import { linkRequestButton, requestLink, settleRequest, type LinkRequestDeps } from "./link-requests.js";

function setup(over: Partial<LinkRequestDeps> = {}, dms = true) {
  let n = 0;
  const cards = new Map<string, string>();
  const send = vi.fn(async (m: { content: string }) => {
    const id = `m${++n}`;
    cards.set(id, m.content);
    return { id };
  });
  const channel = {
    isSendable: () => true,
    isTextBased: () => true,
    send,
    messages: { fetch: async (id: string) => ({ edit: async (m: { content: string }) => void cards.set(id, m.content) }) },
  };
  const dm = vi.fn(async (_m: { content: string }) => {
    if (!dms) throw new Error("Cannot send messages to this user");
  });
  const client = { channels: { fetch: async () => channel }, users: { fetch: async () => ({ send: dm }) } } as unknown as Client;
  const link = vi.fn(async (_id: string, member: string): Promise<IamOutcome> => ({ kind: "linked", member }));
  const d: LinkRequestDeps = {
    store: new LinkRequestStore(openMemoryDatabase()),
    channelId: "77",
    answerChannelId: async () => "88",
    isOfficer: async (id) => id === "officer",
    link,
    giveRole: async () => "Member",
    now: () => new Date(0),
    log: vi.fn(),
    ...over,
  };
  const press = (customId: string, userId: string, messageId: string) => {
    const i = {
      customId,
      user: { id: userId },
      client,
      message: { id: messageId },
      reply: vi.fn(async () => undefined),
      deferUpdate: async () => undefined,
      editReply: vi.fn(async (_m: { content?: string; components: unknown[] }) => undefined),
      followUp: vi.fn(async () => undefined),
    };
    return { i, done: linkRequestButton(i as unknown as ButtonInteraction, d) };
  };
  return { client, d, link, dm, send, cards, press };
}

describe("requestLink", () => {
  it("asks once per name, and replaces the card when another name is picked", async () => {
    const s = setup();
    expect(await requestLink(s.client, "9", "Alpha", s.d)).toBe(true);
    expect(await requestLink(s.client, "9", "Alpha", s.d)).toBe(true);
    expect(s.send).toHaveBeenCalledTimes(1);
    await requestLink(s.client, "9", "Bravo", s.d);
    expect(s.cards.get("m1")).toContain("picked another name");
    expect(s.d.store.of("9")).toMatchObject({ member: "Bravo", messageId: "m2" });
  });

  it("says when the card could not be posted", async () => {
    const s = setup();
    const client = { channels: { fetch: async () => null } } as unknown as Client;
    expect(await requestLink(client, "9", "Alpha", s.d)).toBe(false);
    expect(s.d.store.of("9")).toBeUndefined();
  });
});

describe("linkRequestButton", () => {
  it("lets only an officer decide", async () => {
    const s = setup();
    await requestLink(s.client, "9", "Alpha", s.d);
    const p = s.press("link-approve:9", "9", "m1");
    await p.done;
    expect(p.i.reply).toHaveBeenCalled();
    expect(s.link).not.toHaveBeenCalled();
    expect(s.d.store.of("9")).toBeDefined();
  });

  it("links on Approve, gives the role and tells the newcomer", async () => {
    const s = setup();
    await requestLink(s.client, "9", "Alpha", s.d);
    const p = s.press("link-approve:9", "officer", "m1");
    await p.done;
    expect(s.link).toHaveBeenCalledWith("9", "Alpha");
    expect(p.i.editReply.mock.calls[0]![0]).toMatchObject({ content: "<@9> is **Alpha** and has the Member role. Approved by <@officer>.", components: [] });
    expect(s.dm.mock.calls[0]![0].content).toContain("**Alpha** and have the Member role");
    expect(s.d.store.of("9")).toBeUndefined();
  });

  it("links nobody on Decline, and answers in the welcome channel without direct messages", async () => {
    const s = setup({}, false);
    await requestLink(s.client, "9", "Alpha", s.d);
    await s.press("link-decline:9", "officer", "m1").done;
    expect(s.link).not.toHaveBeenCalled();
    expect(s.send.mock.calls[1]![0].content).toContain("could not confirm");
  });

  it("ignores an old card, so nobody approves a name they did not read", async () => {
    const s = setup();
    await requestLink(s.client, "9", "Alpha", s.d);
    await requestLink(s.client, "9", "Bravo", s.d);
    await s.press("link-approve:9", "officer", "m1").done;
    expect(s.link).not.toHaveBeenCalled();
  });

  it("keeps the card when the website does not answer, and says why when the name was taken meanwhile", async () => {
    const s = setup();
    await requestLink(s.client, "9", "Alpha", s.d);
    s.link.mockResolvedValueOnce({ kind: "failed", error: "did not answer" });
    await s.press("link-approve:9", "officer", "m1").done;
    expect(s.d.store.of("9")).toBeDefined();
    s.link.mockResolvedValueOnce({ kind: "taken", member: "Alpha" });
    const p = s.press("link-approve:9", "officer", "m1");
    await p.done;
    expect(p.i.editReply.mock.calls[0]![0].content).toContain("already linked to another");
    expect(s.dm).not.toHaveBeenCalled();
  });

  it("closes the card after /lead link", async () => {
    const s = setup();
    await requestLink(s.client, "9", "Alpha", s.d);
    await settleRequest(s.client, "9", "officer", "Bravo", s.d);
    expect(s.cards.get("m1")).toBe("<@9> is **Bravo**. Approved by <@officer>.");
    expect(s.d.store.of("9")).toBeUndefined();
  });
});
