import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { captureTime, takenAt, takenFromMetadata, takenFromName } from "./taken.js";

describe("takenFromName", () => {
  it.each([
    ["Screenshot_20261202-194622_Last Asylum.jpg", "2026-12-02 19:46:22"],
    ["Screenshot_2026-12-02-19-46-22-123_com.game.jpg", "2026-12-02 19:46:22"],
    ["Screenshot 2026-12-02 at 19.46.22.png", "2026-12-02 19:46:22"],
    ["Screenshot 2026-12-02 194622.png", "2026-12-02 19:46:22"],
    ["IMG_20261202_194622.jpg", "2026-12-02 19:46:22"],
  ])("reads %s", (name, time) => {
    expect(takenFromName(name)).toBe(time);
  });

  it.each(["IMG_1234.PNG", "image.png", "1577766341522489375.png", "Screenshot_20261302-194622.jpg", "20261202.png"])(
    "finds no time in %s",
    (name) => {
      expect(takenFromName(name)).toBeUndefined();
    },
  );
});

describe("takenFromMetadata", () => {
  it("reads the EXIF date of a JPEG", async () => {
    const jpeg = await sharp({ create: { width: 20, height: 20, channels: 3, background: "#000" } })
      .jpeg()
      .withExif({ IFD0: { DateTime: "2026:12:02 19:46:22" } })
      .toBuffer();
    expect(await takenFromMetadata(jpeg)).toBe("2026-12-02 19:46:22");
  });

  it("finds nothing in a picture without metadata or in no picture", async () => {
    const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: "#000" } }).png().toBuffer();
    expect(await takenFromMetadata(png)).toBeUndefined();
    expect(await takenFromMetadata(new TextEncoder().encode("not a picture"))).toBeUndefined();
  });
});

describe("takenAt", () => {
  it("falls back to the file name", async () => {
    const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: "#000" } }).png().toBuffer();
    expect(await takenAt(png, "Screenshot_20261202-194622.png")).toBe("2026-12-02 19:46:22");
  });
});

describe("captureTime", () => {
  it.each([
    ["an EXIF offset", ["2026:12:02 19:46:22\0+01:00\0"], "2026-12-02 19:46:22+01:00"],
    ["an EXIF offset of zero", ["2026:12:02 19:46:22\0+00:00\0"], "2026-12-02 19:46:22+00:00"],
    ["an offset behind the time", ["<a>2026-12-02T19:46:22.120-03:30</a>"], "2026-12-02 19:46:22-03:30"],
    ["an offset for the times without one", ["2026:12:02 19:46:22\0", "<a>2026-12-02T21:00:00+01:00</a>"], "2026-12-02 19:46:22+01:00"],
    ["a UTC time next to the local one", ["2026:12:02 19:46:22\0", "<a>2026-12-02T18:46:23Z</a>"], "2026-12-02 19:46:22+01:00"],
    ["a UTC time of another moment", ["2026:12:02 19:46:22\0", "<a>2026-12-05T08:12:00Z</a>"], "2026-12-02 19:46:22"],
    ["a UTC time alone", ["date:create\x002026-12-02T18:46:22+00:00"], "2026-12-02 18:46:22Z"],
    ["an offset no zone uses", ["2026-12-02 19:46:22+19:20"], "2026-12-02 19:46:22"],
    ["two EXIF offsets that differ", ["2026:12:02 19:46:22\0+01:00\0+02:00\0"], "2026-12-02 19:46:22"],
  ])("reads %s", (_what, texts, time) => {
    expect(captureTime(texts)).toBe(time);
  });

  it("reads the offset out of a real EXIF block", async () => {
    const jpeg = await sharp({ create: { width: 20, height: 20, channels: 3, background: "#000" } })
      .jpeg()
      .withExif({ IFD2: { DateTimeOriginal: "2026:12:02 19:46:22", OffsetTimeOriginal: "+01:00" } })
      .toBuffer();
    expect(await takenFromMetadata(jpeg)).toBe("2026-12-02 19:46:22+01:00");
  });
});
