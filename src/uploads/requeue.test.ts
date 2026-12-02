import { describe, expect, it } from "vitest";
import { retryTargets, type SeenReply } from "./requeue.js";

const PREFIX = "upload-retry:";
const at = (time: string) => new Date(`2026-12-02T${time}:00Z`);
const reply = (id: string, time: string, ...buttonIds: string[]): SeenReply => ({ id, createdAt: at(time), buttonIds });

describe("retryTargets", () => {
  it("finds the replies that still carry the Retry button, oldest first", () => {
    const replies = [
      reply("r3", "00:50", `${PREFIX}103`),
      reply("r1", "00:48", `${PREFIX}101`),
      reply("thanks", "00:49"),
      reply("other", "00:49", "farm-hit:7"),
    ];
    expect(retryTargets(replies, PREFIX, at("00:00"))).toEqual([
      { postId: "101", replyId: "r1" },
      { postId: "103", replyId: "r3" },
    ]);
  });

  it("takes each post once, by its newest reply", () => {
    const replies = [reply("old", "00:48", `${PREFIX}101`), reply("new", "00:55", `${PREFIX}101`)];
    expect(retryTargets(replies, PREFIX, at("00:00"))).toEqual([{ postId: "101", replyId: "new" }]);
  });

  it("leaves out replies from before the search starts and buttons without a post", () => {
    const replies = [reply("early", "00:10", `${PREFIX}101`), reply("empty", "00:50", PREFIX)];
    expect(retryTargets(replies, PREFIX, at("00:30"))).toEqual([]);
  });
});
