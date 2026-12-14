import { existsSync } from "node:fs";
import { PeopleList, readPeople } from "./cards/people.js";
import { ConfigError, readConfig, SHEET_SETTINGS } from "./config.js";
import { connect } from "./discord/client.js";
import { webOrigin } from "./shares/shares.js";
import { MemberList } from "./members/members.js";
import { isOfficer } from "./members/officers.js";
import { readWebLinks, syncLinks } from "./members/link-sync.js";
import { callWebApp, createSheet, SheetError } from "./sheet/sheet.js";
import { LinkStore, openDatabase } from "./storage/link-store.js";
import { GuideStore } from "./storage/guide-store.js";
import { BoardStore } from "./storage/board-store.js";
import { guidePosts } from "./guide/guide.js";
import { loadPictures } from "./guide/pictures.js";
import { ElixirStore } from "./storage/elixir-store.js";
import { SiegeStore } from "./storage/siege-store.js";
import { KvkStore } from "./storage/kvk-store.js";
import { DailyStore } from "./storage/daily-store.js";
import { QuestStore } from "./storage/quest-store.js";
import { questCards } from "./discord/quest-board.js";
import { readKvkNext } from "./kvk/kvk.js";
import { serverClock } from "./scores/days.js";
import { RankStore } from "./storage/rank-store.js";
import { RecorderStore } from "./storage/recorder-store.js";
import { UploadQueueStore } from "./storage/upload-queue-store.js";
import { download, toJpeg } from "./uploads/jpeg.js";
import { takenAt } from "./uploads/taken.js";
import { MAX_FILE_BYTES } from "./uploads/upload.js";
import { LogChannel, watchActivity } from "./discord/log-channel.js";
// Wispbyte writes its panel variables to .env instead of exporting them; exported variables win.
if (existsSync(".env"))
    process.loadEnvFile(".env");
let config;
try {
    config = readConfig(process.env);
}
catch (e) {
    console.error(e instanceof ConfigError ? e.message : e);
    process.exit(1);
}
const db = openDatabase(config.dataDir);
const links = new LinkStore(db);
const sheet = createSheet({ url: config.sheets.members, secret: config.sheetSecret, fetch: globalThis.fetch });
const memberList = new MemberList(sheet, () => Date.now());
const officerList = new MemberList({ members: () => sheet.officers() }, () => Date.now());
// every line also goes to the logs channel once Carlos is online
const logChannel = new LogChannel();
const log = (line) => {
    console.log(`${new Date().toISOString()} ${line}`);
    logChannel.push(line);
};
const callSheet = async (key, action, args) => {
    const url = config.sheets[key];
    if (!url)
        throw new SheetError(`Carlos has no link to this sheet yet (${SHEET_SETTINGS[key]}). Tell an officer.`, true);
    return (await callWebApp({ url, secret: config.sheetSecret, fetch: globalThis.fetch, timeoutMs: 240_000 }, action, { args }))["result"];
};
const people = new PeopleList(async () => (config.sheets.stats ? readPeople(await callSheet("stats", "people", {})) : []), () => Date.now());
void people.refresh().catch((e) => log(`Player list not loaded: ${String(e)}`));
const officerOfId = (id) => isOfficer(id, { memberOf: (d) => links.memberOf(d), officers: () => officerList.names() });
// the repeating Intel Quest cards (combat readiness check) go out with the KvK vote card on the day it is posted
const kvkStore = new KvkStore(db);
const quests = {
    callSheet,
    store: new QuestStore(db),
    channelId: config.announceChannelId,
    uploadChannelId: config.uploadChannelId,
    ...(config.sheets.elixir
        ? {
            elixir: {
                callSheet,
                store: new ElixirStore(db),
                channelId: config.announceChannelId,
                memberOf: (id) => links.memberOf(id),
                now: () => new Date(),
                log,
            },
        }
        : {}),
    ...(config.sheets.kvk
        ? {
            kvkInviteLater: async (now) => {
                const next = readKvkNext(await callSheet("kvk", "kvkNext", {}));
                if (!next || kvkStore.posts(next.day).inviteMessageId)
                    return false;
                return next.inviteAt > now && serverClock(next.inviteAt).day === serverClock(now).day;
            },
        }
        : {}),
    now: () => new Date(),
    log,
};
const rankStore = new RankStore(db);
const client = await connect({
    config,
    memberList,
    people,
    iam: {
        names: () => memberList.fresh(),
        links,
        now: () => new Date(),
        // only the web-app keeps Discord links (the sheets never did)
        ...(/\/door\/members$/.test(config.sheets.members)
            ? {
                mirror: async (discordId, member) => void (await callSheet("members", "link", { discordId, name: member })),
                unmirror: async (discordId) => void (await callSheet("members", "unlink", { discordId })),
            }
            : {}),
    },
    upload: {
        memberOf: (id) => links.memberOf(id),
        members: () => memberList.names(),
        download: (a) => download(a.url, MAX_FILE_BYTES),
        toJpeg,
        takenAt,
        sheet,
    },
    uploadQueue: new UploadQueueStore(db),
    callSheet,
    isOfficer: officerOfId,
    ...(config.sheets.siege
        ? {
            siege: {
                callSheet,
                store: new SiegeStore(db),
                channelId: config.announceChannelId,
                memberOf: (id) => links.memberOf(id),
                discordOf: (member) => links.holderOf(member, ""),
                now: () => new Date(),
                log,
            },
        }
        : {}),
    ...(config.sheets.kvk
        ? {
            kvk: {
                callSheet,
                store: kvkStore,
                channelId: config.announceChannelId,
                memberOf: (id) => links.memberOf(id),
                questCards: (now) => questCards(quests, now, true),
                now: () => new Date(),
                log,
            },
        }
        : {}),
    ...(config.sheets.coachman
        ? {
            daily: {
                callSheet,
                store: new DailyStore(db),
                channelId: config.announceChannelId,
                discordOf: (member) => links.holderOf(member, ""),
                now: () => new Date(),
                log,
            },
        }
        : {}),
    quests,
    ...(config.guideForumId
        ? {
            guide: {
                forumId: config.guideForumId,
                posts: guidePosts({
                    sheets: config.sheets,
                    uploadChannelId: config.uploadChannelId,
                    announceChannelId: config.announceChannelId,
                }),
                pictures: loadPictures("guide"),
                store: new GuideStore(db),
                log,
            },
            scores: {
                callSheet,
                store: new BoardStore(db),
                forumId: config.guideForumId,
                uploadChannelId: config.uploadChannelId,
                now: () => new Date(),
                log,
            },
        }
        : {}),
    ...(webOrigin(config.sheets.members)
        ? { shares: { callSheet, channelId: config.announceChannelId, origin: webOrigin(config.sheets.members), log } }
        : {}),
    ranks: { sheet, store: rankStore, now: () => new Date(), log },
    recorderPosts: {
        sheet,
        store: new RecorderStore(db),
        ranks: rankStore,
        discordOf: (member) => links.holderOf(member, ""),
        channelId: config.uploadChannelId,
        now: () => new Date(),
        log,
    },
    log,
});
await watchActivity(client, {
    guildId: config.guildId,
    uploadChannelId: config.uploadChannelId,
    channelId: config.logChannelId,
    channel: logChannel,
    log,
});
// the web-app keeps the Discord links since the switch-over: copy them now and every 10 minutes, so a link Carlos
// lost comes back by itself
if (/\/door\/members$/.test(config.sheets.members)) {
    const sync = async () => {
        try {
            const r = syncLinks(readWebLinks(await callSheet("members", "links", {})), links, new Date());
            if (r.restored.length)
                log(`Links restored from the web-app: ${r.restored.join(", ")}`);
            if (r.dropped.length)
                log(`Links the web-app no longer has, forgotten: ${r.dropped.join(", ")}`);
            for (const l of r.resend)
                await callSheet("members", "link", { discordId: l.discordId, name: l.member });
        }
        catch (e) {
            log(`Links not synced with the web-app: ${e instanceof Error ? e.message : String(e)}`);
        }
    };
    void sync();
    setInterval(() => void sync(), 10 * 60_000).unref();
}
for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => {
        log(`${signal}: Carlos goes offline.`);
        void logChannel
            .flush()
            .finally(() => client.destroy())
            .finally(() => {
            db.close();
            // timers (the siege board) and open requests would keep Node running, and Wispbyte waits for the exit
            process.exit(0);
        });
    });
}
//# sourceMappingURL=main.js.map