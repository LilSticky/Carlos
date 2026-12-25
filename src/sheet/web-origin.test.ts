import { describe, expect, it } from "vitest";
import { webOrigin } from "./web-origin.js";

describe("webOrigin", () => {
  it("takes the address from any door of the web-app, the siege door too", () => {
    expect(webOrigin("https://example.test/door/members")).toBe("https://example.test");
    expect(webOrigin("https://example.test/door/siege")).toBe("https://example.test");
    expect(webOrigin("https://example.test:8443/door/siege/")).toBe("https://example.test:8443");
  });

  it("knows no address for a sheet", () => {
    expect(webOrigin("https://script.google.com/macros/s/x/exec")).toBeNull();
  });
});
