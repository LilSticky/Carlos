import { describe, expect, it } from "vitest";
import { createSheet, NOT_CONNECTED, SheetError } from "./sheet.js";

const URL_ = "https://script.google.com/macros/s/abc/exec";
const SECRET = "a-secret-that-is-long-enough";

function fakeFetch(reply: (body: Record<string, unknown>) => Response | Promise<Response>) {
  const calls: Record<string, unknown>[] = [];
  const fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    expect(String(url)).toBe(URL_);
    expect(init?.method).toBe("POST");
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    calls.push(body);
    return reply(body);
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}

const json = (o: unknown) => new Response(JSON.stringify(o), { headers: { "content-type": "application/json" } });

describe("sheet", () => {
  it("lists the members, sending the secret", async () => {
    const f = fakeFetch(() => json({ ok: true, result: { members: ["Alpha", "Bravo"] } }));
    const sheet = createSheet({ url: URL_, secret: SECRET, fetch: f.fetch });
    expect(await sheet.members()).toEqual(["Alpha", "Bravo"]);
    expect(f.calls).toEqual([{ secret: SECRET, action: "members", args: {} }]);
  });

  it("lists the officers", async () => {
    const f = fakeFetch(() => json({ ok: true, result: { officers: ["Alpha"] } }));
    expect(await createSheet({ url: URL_, secret: SECRET, fetch: f.fetch }).officers()).toEqual(["Alpha"]);
  });

  it("sends a picture as base64 and returns the name as the sheet writes it", async () => {
    const f = fakeFetch(() => json({ ok: true, result: { member: "Alpha" } }));
    const sheet = createSheet({ url: URL_, secret: SECRET, fetch: f.fetch });
    const member = await sheet.sendPicture({ member: "alpha", uploadId: "dc-123456789", index: 0, count: 2, jpeg: new Uint8Array([0xff, 0xd8, 1]) });
    expect(member).toBe("Alpha");
    expect(f.calls[0]).toEqual({ secret: SECRET, action: "picture", args: { name: "alpha", uploadId: "dc-123456789", index: 0, count: 2, b64: "/9gB" } });
  });

  it("asks what uploads earned and reads their ranks", async () => {
    const uploads = [
      { uploadId: "dc-1", status: "done", points: 63, rank: { tier: "SSR", stars: 5 } },
      { uploadId: "dc-2", status: "waiting", points: null, rank: null },
    ];
    const f = fakeFetch(() => json({ ok: true, result: { uploads } }));
    const sheet = createSheet({ url: URL_, secret: SECRET, fetch: f.fetch });
    expect(await sheet.uploadRanks(["dc-1", "dc-2"])).toEqual(uploads);
    expect(f.calls[0]).toEqual({ secret: SECRET, action: "uploadRanks", args: { uploadIds: ["dc-1", "dc-2"] } });
  });

  it("does not ask about no uploads, and refuses a rank it cannot read", async () => {
    const f = fakeFetch(() => json({ ok: true, result: { uploads: [{ uploadId: "dc-1", status: "done", points: 1, rank: { tier: "MR", stars: 1 } }] } }));
    const sheet = createSheet({ url: URL_, secret: SECRET, fetch: f.fetch });
    expect(await sheet.uploadRanks([])).toEqual([]);
    expect(f.calls).toEqual([]);
    await expect(sheet.uploadRanks(["dc-1"])).rejects.toThrow(SheetError);
  });

  it("reads all five rarities with up to six stars, and refuses a seventh star", async () => {
    const rank = (tier: string, stars: number) => [{ uploadId: "dc-1", status: "done", points: 1, rank: { tier, stars } }];
    const ok = createSheet({ url: URL_, secret: SECRET, fetch: fakeFetch(() => json({ ok: true, result: { uploads: rank("N", 6) } })).fetch });
    expect((await ok.uploadRanks(["dc-1"]))[0]?.rank).toEqual({ tier: "N", stars: 6 });
    const r = createSheet({ url: URL_, secret: SECRET, fetch: fakeFetch(() => json({ ok: true, result: { uploads: rank("R", 1) } })).fetch });
    expect((await r.uploadRanks(["dc-1"]))[0]?.rank).toEqual({ tier: "R", stars: 1 });
    const bad = createSheet({ url: URL_, secret: SECRET, fetch: fakeFetch(() => json({ ok: true, result: { uploads: rank("UR", 7) } })).fetch });
    await expect(bad.uploadRanks(["dc-1"])).rejects.toThrow(SheetError);
  });

  it("passes the sheet's own error text on", async () => {
    const f = fakeFetch(() => json({ ok: false, error: "Many uploads right now. Please try again in an hour." }));
    await expect(createSheet({ url: URL_, secret: SECRET, fetch: f.fetch }).members()).rejects.toThrow(
      new SheetError("Many uploads right now. Please try again in an hour."),
    );
  });

  it("calls a refused secret a setup problem", async () => {
    const f = fakeFetch(() => json({ ok: false, error: "Not allowed." }));
    const error = await createSheet({ url: URL_, secret: SECRET, fetch: f.fetch }).members().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SheetError);
    expect((error as SheetError).message).toBe(NOT_CONNECTED);
    expect((error as SheetError).setup).toBe(true);
  });

  it("calls an HTML answer (a wrong link) a setup problem", async () => {
    const f = fakeFetch(() => new Response("<html>Sign in</html>", { headers: { "content-type": "text/html" } }));
    const error = await createSheet({ url: URL_, secret: SECRET, fetch: f.fetch }).members().catch((e: unknown) => e);
    expect((error as SheetError).setup).toBe(true);
  });

  it("says when the sheet cannot be reached", async () => {
    const fetch = (async () => {
      throw new TypeError("network down");
    }) as typeof globalThis.fetch;
    await expect(createSheet({ url: URL_, secret: SECRET, fetch }).members()).rejects.toThrow(/did not answer/);
  });

  it("says when the sheet answers with an HTTP error", async () => {
    const f = fakeFetch(() => new Response("busy", { status: 503 }));
    await expect(createSheet({ url: URL_, secret: SECRET, fetch: f.fetch }).members()).rejects.toThrow(/HTTP 503/);
  });
});

describe("sheet recordings", () => {
  it("lists the kinds a recording can show", async () => {
    const f = fakeFetch(() => json({ ok: true, result: { kinds: [{ key: "hunt", label: "Hunt Battle" }] } }));
    expect(await createSheet({ url: URL_, secret: SECRET, fetch: f.fetch }).kinds()).toEqual([{ key: "hunt", label: "Hunt Battle" }]);
    expect(f.calls).toEqual([{ secret: SECRET, action: "kinds", args: {} }]);
  });

  it("opens a recording and sends its parts as base64", async () => {
    const f = fakeFetch((b) =>
      b["action"] === "recording"
        ? json({ ok: true, result: { id: "rec-1", parts: 2, partBytes: 8, name: "Alpha" } })
        : json({ ok: true, result: { done: false } }),
    );
    const sheet = createSheet({ url: URL_, secret: SECRET, fetch: f.fetch });
    expect(await sheet.startRecording({ member: "alpha", kind: "hunt", size: 12, mime: "video/mp4" })).toEqual({
      id: "rec-1",
      parts: 2,
      partBytes: 8,
      name: "Alpha",
    });
    await sheet.sendPart("rec-1", 1, new Uint8Array([0xff, 0xd8, 1]));
    expect(f.calls).toEqual([
      { secret: SECRET, action: "recording", args: { name: "alpha", kind: "hunt", size: 12, mime: "video/mp4" } },
      { secret: SECRET, action: "part", args: { id: "rec-1", index: 1, b64: "/9gB" } },
    ]);
  });

  it("calls a recording answer without an ID a setup problem", async () => {
    const f = fakeFetch(() => json({ ok: true, result: {} }));
    const error = await createSheet({ url: URL_, secret: SECRET, fetch: f.fetch })
      .startRecording({ member: "a", kind: "hunt", size: 1, mime: "video/mp4" })
      .catch((e: unknown) => e);
    expect((error as SheetError).setup).toBe(true);
  });
});
