import { describe, expect, it } from "vitest";
import { LogChannel, pack } from "./log-channel.js";

describe("pack", () => {
  it("puts lines into code blocks of at most 2000 characters", () => {
    const lines = Array.from({ length: 50 }, (_, n) => `${n} ${"x".repeat(100)}`);
    const messages = pack(lines);
    expect(messages.length).toBeGreaterThan(1);
    for (const m of messages) {
      expect(m.length).toBeLessThanOrEqual(2000);
      expect(m.startsWith("```\n") && m.endsWith("\n```")).toBe(true);
    }
    expect(messages.join("\n")).toContain("49 x");
  });

  it("cannot close the code block early", () => {
    expect(pack(["a ``` b"])).toEqual(["```\na ''' b\n```"]);
  });
});

describe("LogChannel", () => {
  it("keeps lines until the channel is attached, then sends them in one message", async () => {
    const sent: string[] = [];
    const channel = new LogChannel(60_000);
    channel.push("one");
    channel.push("two");
    await channel.flush();
    expect(sent).toEqual([]);
    channel.attach(async (text) => {
      sent.push(text);
    });
    await channel.flush();
    expect(sent).toEqual(["```\none\ntwo\n```"]);
  });

  it("does not log its own failed sends", async () => {
    const channel = new LogChannel(60_000);
    let calls = 0;
    channel.attach(async () => {
      calls++;
      throw new Error("Missing Access");
    });
    channel.push("one");
    await channel.flush();
    await channel.flush();
    expect(calls).toBe(1);
  });
});
