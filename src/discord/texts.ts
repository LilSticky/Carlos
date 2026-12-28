import type { ExportOutcome } from "../exports/exports.js";
import type { IamOutcome } from "../members/iam.js";
import type { LoginCodeOutcome, OwnLoginCodeOutcome } from "../members/login-code.js";
import type { RecorderOutcome } from "../recorder/recorder.js";
import type { UploadOutcome } from "../uploads/upload.js";

/** Everything Carlos says in Discord, in one place. */

/** The welcome post for a newcomer on the server. */
export function welcomeText(userId: string): string {
  return (
    `Welcome, <@${userId}>! I am Carlos, the alliance's bot. You are a Guest for now.\n` +
    "Playing in our alliance? Press **I'm in the alliance** and pick your in-game name. An R4 confirms it, then you get your role."
  );
}

/** The welcome post for someone who was linked before they joined (or came back). */
export function welcomeBackText(userId: string, member: string, role?: string): string {
  return `Welcome back, <@${userId}>! You are **${member}**${role ? ` and have the ${role} role` : ""}.`;
}

export const GUEST_TEXT = "Enjoy your visit! You stay a Guest. If you join the alliance later, tell me your name with **/iam**.";

/** The card for the officers: someone picked a name. */
export function linkRequestText(userId: string, member: string): string {
  return `<@${userId}> says they are **${member}** in the game. Is that right? With **Approve** they are linked and get their role; until then they stay a Guest.`;
}

export function requestDoneText(userId: string, member: string, officerId: string, approved: boolean, role?: string): string {
  return approved
    ? `<@${userId}> is **${member}**${role ? ` and has the ${role} role` : ""}. Approved by <@${officerId}>.`
    : `<@${userId}> is not **${member}**. Declined by <@${officerId}>.`;
}

/** An earlier card of someone who picked another name since. */
export function requestStaleText(userId: string, member: string): string {
  return `<@${userId}> no longer asks to be **${member}**: they picked another name.`;
}

export function approvedText(userId: string, member: string, role?: string): string {
  return `<@${userId}>, an officer confirmed you: you are **${member}**${role ? ` and have the ${role} role` : ""}. Type **/help** to see what I can do for you.`;
}

export function declinedText(userId: string, member: string): string {
  return `<@${userId}>, an officer could not confirm that you are **${member}**. Wrong name? Pick yours with **/iam**. If it is right, write to an R4 in the game.`;
}

/** Added to the answer of /iam and /lead link when Carlos gave the role along with it. */
export function withRole(text: string, role: string | undefined): string {
  return role ? `${text}\nDiscord role: **${role}**.` : text;
}

export function iamText(outcome: IamOutcome, uploadChannelId: string): string {
  switch (outcome.kind) {
    case "linked":
      return `Thanks, you are **${outcome.member}**. Post your screenshots in <#${uploadChannelId}>, up to 10 at once, or send them with **/whisper** so only Carlos sees them.`;
    case "unchanged":
      return `You are already **${outcome.member}**.`;
    case "unknown":
      return `**${outcome.typed}** is not on the member list. Check the spelling, or pick your name from the suggestions of **/iam name:**. Not on it yet? Ask an officer to add you, then try again.`;
    case "locked":
      return `You are already **${outcome.member}**. Only an officer can change that: ask one, they fix it with /lead link.`;
    case "pending":
      return `Thanks! An R4 checks that you are **${outcome.member}**. As soon as they confirm it, you get your role and I tell you.`;
    case "officer-name":
      return `**${outcome.member}** is an R4 or R5, and those names are linked by an officer. Ask one to use /lead link for you.`;
    case "taken":
      return `**${outcome.member}** is already linked to another Discord account. If that is wrong, ask an officer: they can fix it with /lead link.`;
    case "failed":
      return outcome.error;
  }
}

export function linkText(outcome: IamOutcome, userId: string): string {
  return outcome.kind === "linked" ? `<@${userId}> is now **${outcome.member}**.` : iamText(outcome, "");
}

/** What Carlos says to the asker about an export (the text itself goes in separate messages). */
export function exportText(outcome: ExportOutcome): string {
  switch (outcome.kind) {
    case "officers-only":
      return "Only R4 and R5 can do that. If you are one, tell Carlos who you are with **/iam** first.";
    case "draft":
      return "Next week's schedule is still being planned. The officers post it once it is locked in.";
    case "failed":
      return outcome.error;
    case "shown":
      if (outcome.post) return `Posted: ${outcome.def.label}.${outcome.lockedNow ? " The schedule is locked in now." : ""}`;
      return `**${outcome.def.label}**${outcome.draft ? " (draft: not locked in yet, members can't see it)" : ""}`;
  }
}

/** Failed uploads a second try can fix: the Retry button under the reply sends the same pictures again. */
export function canRetryUpload(outcome: UploadOutcome): boolean {
  return outcome.kind === "not-linked" || outcome.kind === "not-a-member" || outcome.kind === "failed";
}

/**
 * A post in the upload channel that has to wait its turn (the upload queue). `until`: when its pictures go out,
 * shown as a countdown in the reader's own time.
 */
export function queuedText(until?: Date): string {
  const when = until ? `<t:${Math.ceil(until.getTime() / 1000)}:R>` : "as soon as it is their turn";
  return `Many uploads right now. Your screenshots are kept and go out by themselves ${when}. No need to post them again.`;
}

/** `retry`: the reply carries the Retry button (a post in the upload channel), so it says to press it. */
export function uploadText(outcome: UploadOutcome, retry = false): string | undefined {
  const again = retry ? "press **Retry**" : "send your screenshots again";
  switch (outcome.kind) {
    case "not-linked":
      return `Who are you in the game? Tell me once with **/iam**, then ${again}.`;
    case "not-a-member":
      return `**${outcome.member}** is not on the member list any more. Pick your name again with **/iam**, or ask an officer. Then ${again}.`;
    case "no-pictures":
      return undefined; // a chat line in the channel: say nothing
    case "unreadable":
      return `Picture ${outcome.index + 1} cannot be opened. Nothing was sent. Send normal screenshots and try again.`;
    case "sent": {
      const what = outcome.count === 1 ? "1 picture" : `${outcome.count} pictures`;
      const left = outcome.skipped ? ` (${outcome.skipped} other file${outcome.skipped === 1 ? "" : "s"} left out)` : "";
      return `Thanks, **${outcome.member}**! ${what} sent to the officers${left}. They are read within the next minutes.`;
    }
    case "failed":
      if (retry) {
        return outcome.sent
          ? `${outcome.error} Only ${outcome.sent} of ${outcome.count} pictures arrived: press **Retry** later to send all of them again.`
          : `${outcome.error} Press **Retry** to send them again.`;
      }
      return outcome.sent
        ? `${outcome.error} Only ${outcome.sent} of ${outcome.count} pictures arrived: send all of them again later.`
        : outcome.error;
  }
}


/**
 * /lead key: the new login code, only to the officer, with the in-game mail to send on (the same mail the website's
 * Admin, Access page gives).
 */
export function loginCodeText(outcome: LoginCodeOutcome): string {
  if (outcome.kind === "failed") return outcome.error;
  return [
    `New login code for **${outcome.member}**. Send them this in-game mail; only you see it here:`,
    "```",
    `Your login code for the alliance website: ${outcome.code}`,
    `Open ${outcome.site}, type it in and choose "Sign in". Keep it to yourself.`,
    "```",
    `Any code ${outcome.member} had before no longer works. Their recorder key stays.`,
  ].join("\n");
}

/** /login: the member's own login code, only to them. */
export function ownLoginCodeText(outcome: OwnLoginCodeOutcome): string {
  switch (outcome.kind) {
    case "code":
      return [
        `Your login code for the alliance website, **${outcome.member}**. Only you see it here:`,
        "```",
        outcome.code,
        "```",
        `Open ${outcome.site}, type it in and choose **Sign in**. The same code works on all your devices; keep it to yourself.`,
        "Any code you had before no longer works, so the devices that used it ask for this one. Your recorder key stays.",
      ].join("\n");
    case "who":
      return "Who are you in the game? Tell Carlos once with **/iam**, then use **/login** again.";
    case "failed":
      return outcome.error;
  }
}

/** /recorder: the connect code is shown only here, only to the member. */
export function recorderText(outcome: RecorderOutcome): string {
  switch (outcome.kind) {
    case "key":
      return [
        `Your recorder key, **${outcome.member}**. Paste this whole code into LAP Recorder once (Connect):`,
        "```",
        outcome.code,
        "```",
        "Keep it to yourself: it sends screenshots under your name. Any key you had before no longer works. Lost your phone? Use **/recorder** with **off: True**.",
      ].join("\n");
    case "revoked":
      return outcome.had
        ? `Your recorder key is off, **${outcome.member}**. Use **/recorder** for a new one.`
        : `You had no recorder key, **${outcome.member}**. Use **/recorder** to get one.`;
    case "who":
      return "Who are you in the game? Tell Carlos once with **/iam**, then use **/recorder** again.";
    case "failed":
      return outcome.error;
  }
}
