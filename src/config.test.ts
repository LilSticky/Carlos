import { describe, expect, it } from "vitest";
import { ConfigError, readConfig } from "./config.js";

const good = {
  DISCORD_TOKEN: "token",
  DISCORD_APP_ID: "123456789012345678",
  GUILD_ID: "223456789012345678",
  UPLOAD_CHANNEL_ID: "323456789012345678",
  MEMBERS_URL: "https://script.google.com/macros/s/AKfy-abc_123/exec",
  SHEET_SECRET: "a-secret-that-is-long-enough",
};

describe("readConfig", () => {
  it("reads every setting and defaults the data folder", () => {
    expect(readConfig(good)).toEqual({
      discordToken: "token",
      appId: "123456789012345678",
      guildId: "223456789012345678",
      uploadChannelId: "323456789012345678",
      sheetSecret: "a-secret-that-is-long-enough",
      dataDir: "data",
      sheets: { members: "https://script.google.com/macros/s/AKfy-abc_123/exec" },
      announceChannelId: "1575230778902716446",
      logChannelId: "1577065040572579870",
      roleSync: "preview",
      linkRequestChannelId: "1577065040572579870",
      roleIds: {},
    });
  });

  it("only previews role changes until ROLE_SYNC is on, and takes role IDs", () => {
    const c = readConfig({ ...good, ROLE_SYNC: "ON", ROLE_GUEST_ID: "723456789012345678", WELCOME_CHANNEL_ID: "823456789012345678" });
    expect(c).toMatchObject({ roleSync: "on", roleIds: { guest: "723456789012345678" }, welcomeChannelId: "823456789012345678" });
    expect(() => readConfig({ ...good, ROLE_SYNC: "yes" })).toThrow(/ROLE_SYNC must be off, preview or on/);
  });

  it("posts announcements in the announcement channel, not in the old siege channel", () => {
    expect(readConfig({ ...good, SIEGE_CHANNEL_ID: "523456789012345678" }).announceChannelId).toBe("1575230778902716446");
    expect(readConfig({ ...good, ANNOUNCE_CHANNEL_ID: "623456789012345678" }).announceChannelId).toBe("623456789012345678");
  });

  it("keeps the links of the sheets that have one", () => {
    const url = "https://script.google.com/macros/s/AKfy-kvk/exec";
    expect(readConfig({ ...good, KVK_URL: url, STATS_URL: " " }).sheets).toEqual({ kvk: url, members: good.MEMBERS_URL });
    expect(() => readConfig({ ...good, EVENTS_URL: "https://example.com" })).toThrow(/EVENTS_URL must be the \/exec link/);
  });

  it("finds Alliance Duel next to the members door, which only the web-app has", () => {
    expect(readConfig(good).sheets.duel).toBeUndefined();
    const own = "https://other.example.org/door/duel";
    expect(readConfig({ ...good, MEMBERS_URL: "https://alliance.example.org/door/members", DUEL_URL: own }).sheets.duel).toBe(own);
  });

  it("finds the Elixir Scramble door next to the members door, which only the web-app has", () => {
    expect(readConfig(good).sheets.elixir).toBeUndefined();
    expect(readConfig({ ...good, MEMBERS_URL: "https://alliance.example.org/door/members" }).sheets.elixir).toBe("https://alliance.example.org/door/elixir");
    const own = "https://other.example.org/door/elixir";
    expect(readConfig({ ...good, MEMBERS_URL: "https://alliance.example.org/door/members", ELIXIR_URL: own }).sheets.elixir).toBe(own);
  });

  it("takes the web-app's door of an area after the switch-over", () => {
    const door = "https://alliance.example.org/door/members";
    expect(readConfig({ ...good, MEMBERS_URL: door, KVK_URL: "https://alliance.example.org/door/kvk" }).sheets).toEqual({
      members: door,
      kvk: "https://alliance.example.org/door/kvk",
      duel: "https://alliance.example.org/door/duel",
      elixir: "https://alliance.example.org/door/elixir",
    });
    expect(() => readConfig({ ...good, MEMBERS_URL: "http://alliance.example.org/door/members" })).toThrow(/MEMBERS_URL/);
    expect(() => readConfig({ ...good, MEMBERS_URL: "https://alliance.example.org/members" })).toThrow(/MEMBERS_URL/);
  });


  it("names every missing or wrong setting, without its value", () => {
    let error: unknown;
    try {
      readConfig({ ...good, DISCORD_TOKEN: " ", MEMBERS_URL: "https://example.com/exec", SHEET_SECRET: "short-secret" });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ConfigError);
    const problems = (error as ConfigError).problems;
    expect(problems).toEqual([
      "DISCORD_TOKEN is missing",
      "SHEET_SECRET must be the BOT_SECRET of the sheets' web apps (24 characters or more)",
      "MEMBERS_URL must be the /exec link of the sheet's web app or the web-app's https://<host>/door/<area> address",
    ]);
    expect((error as Error).message).not.toContain("short-secret");
  });

  it("refuses an ID that is not a Discord ID", () => {
    expect(() => readConfig({ ...good, GUILD_ID: "my server" })).toThrow(/GUILD_ID must be a Discord ID/);
  });
});
