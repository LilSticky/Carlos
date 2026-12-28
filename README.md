# Carlos

Carlos, the Alliance Attendant, is the Discord bot for **one** alliance in Last Asylum: Plague. It brings the
alliance's Google Sheets (rebirth-sheets: Alliance Members, Coachman Express and the others) into the
alliance's Discord server. It is built like Neil (TypeScript, discord.js, zod, node:sqlite, vitest), but
for a single alliance with only a few channels.

## What it does now

The full command plan, with who sees what, is in `COMMANDS.md`.

**For every member**, each command shows one thing, only to whoever asks:

- **/iam `name`**: a member picks their name from the alliance member list (autocomplete). Carlos keeps the
  link in its own database. The sheets never store Discord IDs.
- **Screenshots in the upload channel**: a member posts up to 10 pictures in one message. Carlos turns them
  into JPEGs like the upload page does (longest edge 2400 px, quality 88) and sends them as **one** upload
  to the Upload Inbox of Alliance Members. From there, the existing AI pipeline reads them every 10 minutes.
  ⏳ while it works, then ✅ or ❌ and a reply. A failure a second try can fix (not linked with /iam yet,
  the sheet's fault) gets a **Retry** button: only the sender can press it, and the post need not be repeated.
  The posts go through an **upload queue** kept in Carlos's database: one upload after the other, oldest first,
  so a spike reaches the sheet as a steady stream. When the sheet takes no more for now (its limit of pictures
  per hour, busy, no answer), the queue waits and goes on by itself with the picture it stopped at, also after
  a restart; whoever waits a minute or more is told once when their pictures go out. An upload fails only after
  a day in the queue. /whisper does not use the queue. On every start and every 6 hours Carlos also looks
  through the last 3 days of the upload channel for his own replies that still carry the Retry button (failed
  uploads nobody tried again) and queues those again by himself; a sender who is still not linked is left
  alone. So a picture is given up only after three days of tries.
- **/whisper `picture` … `picture10`**: the same upload, but private. It works in any channel, and only the
  sender sees the pictures and Carlos's answer. The officers find the upload in the Upload Inbox as usual.
- **Rankings** (AD scores, KvK, Hunt Battle, Cheese Trap and others) no longer go through Discord: R4 and R5
  send them with LAP Recorder's page macro, straight to Alliance Members. Carlos reads no videos.
- **/player `name`**: a player's combat card from Alliance Statistics, for members and players seen in
  reports. No AD scores, donations or other member numbers.
- **/farms**: players without an alliance tag with lots of resources, from scout reports, in three lists and menus:
  most grain, most timber, most herb. Picking one reserves it under your name for 15 minutes; **Hit** puts it on
  cooldown. Not there any more? **Gone? Retrace** asks the tracker where it went.
- **/rotation**: this week's coachman schedule as a card, set-up times in each reader's own time, for everyone in the channel (a draft stays hidden from
  members). Not /schedule, because Discord's own /schedule hides an app's command of that name.
- **/faq** `topic`: the driver guide or the house rules, only to the asker. The alliance messages (schedule,
  daily message, events, AD notice, Elixir teams, KvK roster) are for R4 and R5: **/lead text** and **/lead post**.
- **The guide forum** (`GUIDE_FORUM_ID`): one forum post per topic that explains Carlos to members: how to
  send screenshots, which screens Carlos can read (each with example pictures from `guide/`), the cards, farms,
  texts and the Undead Siege. The texts live in `src/guide/guide.ts` and reuse the /help texts. On every start
  Carlos compares each post with what it posted last time and edits only the ones that changed, so a new
  version updates the forum by itself. "Start here" is pinned on top. Officer features are left out.

**For R4 and R5**, everything is under **/lead**: `post` (a member text in the channel for everyone; posting
the schedule locks it in, like its first export), `link` (set which member a Discord account is), `driver`,
`notice`, `vote` and `stats` (a member's full numbers).

**Officers** are the members ranked R4 or R5 on the member list in the sheet, linked with /iam. Discord shows
/lead only to members who may manage roles (a server admin can change that under *Server Settings >
Integrations > Carlos*), but that only hides it: Carlos checks the rank on the sheet every time.

## Discord roles and newcomers

Carlos keeps three roles in step with the member list of the web-app: **Member** for R1 to R4,
**R4** on top of it for an R4, **Guest** for everyone else. The member list decides: a role changed by hand in
Discord is set back within 10 minutes. **R5 stays manual**: Carlos never touches someone who is R5 on the member list
or has the R5 role.

- **Newcomers need an R4 or R5.** Whoever does not have the Member role yet and picks a name (welcome post or /iam) stays
  a Guest: Carlos posts a card with *Approve* and *Decline* in `LINK_REQUEST_CHANNEL_ID` (default: the logs channel).
  Approve links them and gives the role; Carlos tells them by direct message, or in the welcome channel. Who has the
  Member role already links themselves at once with /iam.
- After Approve, /iam or /lead link the role comes at once; a new rank, or a member who left, with the next
  link sync (every 10 minutes). An account an officer unlinks on the website becomes a Guest too.
- Accounts that never linked keep the roles they have.
- When more than 10 members are gone at once, they keep their role for a day, in case the member list is wrong.
- **Onboarding**: whoever joins the server becomes a Guest and is welcomed with two buttons. *I'm in the alliance*
  offers the names that look like theirs, or a form to type it, and asks the officers; *Just visiting* leaves them a Guest.
- Nobody links themselves to the name of an R4 or R5 (also with /iam): an officer does it with /lead link.

`ROLE_SYNC` switches it: `preview` (the default) only writes to the logs channel what Carlos would change, `on` does
it and welcomes newcomers, `off` stops it. On Discord it needs:

1. the permission *Manage Roles* for Carlos, and his own role above R4, Member and Guest (*Server Settings > Roles*);
2. **Server Members Intent** in the developer portal (*Bot*), to see who joins. Without it the roles still work, and
   Carlos logs that he welcomes nobody;
3. for the welcome, *View Channel* and *Send Messages* in the channel where Discord announces new members, or in
   `WELCOME_CHANNEL_ID`.

## How it reaches the sheets

Every sheet has its own web app, and Carlos sends `{ secret, action, ... }` to it as JSON:

- `Bot.js` in Alliance Members (`MEMBERS_URL`, required) for the member and officer lists, the screenshots
  (its `members/Uploads.js`), and
  the farms;
- `Bot.js` with its `BotActions.js` in Coachman Express, Event Calendar, KvK Planning and Alliance
  Statistics (`COACHMAN_URL`, `EVENTS_URL`, `KVK_URL`, `STATS_URL`) for search and exports. A sheet without a link has no commands.
- Undead Siege (the web-app's `/door/siege`, `SIEGE_URL`, action `help`): when the help list of a siege opens, shortly
  before the start, Carlos posts its link in the announcement channel with `@here`, and says how many members need a
  squad. When everyone holds alone, Carlos posts nothing. Buttons of older posts answer with the link.
- Elixir Scramble (the web-app's `/door/elixir`, found next to the members door; `ELIXIR_URL` overrides it; actions
  `next`, `wish`): once the week's sign-up opens, Carlos posts the sign-up card with Team A, Team B and Withdraw and
  each team's match time. A press is the pressing member's wish (their `/iam` name), the same one as on the website;
  the card shows only the count per team, follows the website's sign-ups every 5 minutes and loses its buttons when
  the sign-up closes on Day III.
- KvK Planning (`KVK_URL`, actions `kvkNext`, `kvkAnswer`, `kvkReadiness`): before each Day VI battle Carlos posts
  the KvK vote card with Participate, Stay out and Don't know yet (stored as Maybe). Answers go into the sheet's Discord Votes tab and win over the
  imported in-game vote. When Day VI starts the card closes and Carlos posts the KvK Readiness card.
- Coachman Express (`COACHMAN_URL`, action `daily`): three hours before each day's set-up Carlos posts that day's
  caravan card (driver, guard, set-up and boarding as Discord timestamps) in the announcement channel, without `@here`, and mentions the driver when their account is
  linked with /iam. Once a day; a restart does not post it again.
- All invitation cards, votes and `/lead post` announcements go to the announcement channel (`ANNOUNCE_CHANNEL_ID`)
  with `@here`. Carlos needs the permission *Mention @everyone, @here and All Roles* there.
- **The logs channel** (`LOG_CHANNEL_ID`, default `1577065040572579870`): everything Carlos logs (start, posts, sheet
  errors, failures) plus one line per command, button, menu choice and upload, with the user's name and ID. Events are
  debounced: the first one starts a 10-minute window, and Carlos then posts ONE summary of that window (time span,
  number of events, each kind of event once with its time and ×n), without pings (`src/discord/log-channel.ts`). So
  there is at most one log message every 10 minutes, and none when nothing happens. On shutdown the open window is
  sent at once. The console log stays as it is, line by line.
  Carlos needs *View Channel* and *Send Messages* there; without them he logs to the console only and says so once.

Each web app answers `{ ok, ... }` and only to a request that carries its `BOT_SECRET` script property. That
is the same text in every sheet, and Carlos's `SHEET_SECRET`. The sheets build every text themselves; Carlos
only fetches it.

## Setup

1. **Discord developer portal**: create the application *Carlos*. Under *Bot*, switch on **Message Content
   Intent**, because Carlos has to see the attachments. Invite it with the scopes `bot` and
   `applications.commands` and the permissions *View Channel*, *Send Messages*, *Read Message History* and
   *Add Reactions*. For the guide forum also *Create Posts* and *Manage Threads* in that forum (to pin
   "Start here" and reopen archived posts). Forum tags named *Start here*, *Screenshots*, *Commands* and
   *Events* are applied when the forum has them.
2. **Upload web app**: add the script property `BOT_SECRET` (24 characters or more, random), push and
   update the existing deployment (`upload/MAINTENANCE.md`).
3. **Settings**: copy `env.example` to `.env` locally, or set the same variables in the Wispbyte panel.
4. `npm ci`, `npm run build`, `npm start`. The slash commands are registered on the alliance server at
   every start.

## Hosting on Wispbyte

Every green push to `main` makes CI add one commit to the `deploy` branch, which holds only `dist/`, the runtime
`package.json` and lockfile, and `build-info.json`. The server pulls it on every start.

**Startup** settings:

| Field | Value |
|---|---|
| Git Repo Address | `https://github.com/LilSticky/Carlos` |
| Install Branch | `deploy` |
| User Uploaded Files | `0` |
| Auto Update | `1` |
| JS file | `dist/main.js` |
| Git Username / Git Access Token | empty (the repository is public) |

**Environment**: the variables of `env.example`. Wispbyte keeps them in `.env` in the server folder rather than
exporting them, and Carlos reads that file at startup. Never delete `.env` in the file manager. If it is gone,
create it there with one `NAME=value` line per variable.

**First clone.** Wispbyte won't start an empty folder, and *Reinstall* does not clone. So once, in **Files**:
delete everything except `.env`, create `dist/main.js` with the following content, start the server, wait for `Bootstrap done`,
then restart.

```js
// One-time Wispbyte bootstrap: turns the server folder into a checkout of the deploy branch.
const { execFileSync } = require("node:child_process");
const { rmSync } = require("node:fs");
const git = (...args) => execFileSync("git", args, { stdio: "inherit" });
rmSync("dist", { recursive: true, force: true });
git("init", "-q");
git("remote", "add", "origin", "https://github.com/LilSticky/Carlos");
git("fetch", "-q", "origin", "deploy");
git("checkout", "-q", "-b", "deploy", "--track", "origin/deploy");
console.log("Bootstrap done: restart the server.");
```

## Develop

```powershell
npm test
```
```powershell
npm run typecheck
```
