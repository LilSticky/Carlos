import { describe, expect, it } from "vitest";
import { noPing } from "./announce.js";

describe("noPing", () => {
  it("keeps @everyone and @here in a sheet text from pinging", () => {
    const out = noPing("Hi @everyone, see @here and mail@example.org");
    expect(out).not.toMatch(/@everyone|@here/);
    expect(out.replace(/​/g, "")).toBe("Hi @everyone, see @here and mail@example.org");
  });
});
