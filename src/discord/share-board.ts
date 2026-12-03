import type { Client } from "discord.js";
import type { CallSheet } from "../exports/exports.js";
import { readNewShares, shareEmbed } from "../shares/shares.js";
import { announce } from "./announce.js";

export interface ShareDeps {
  readonly callSheet: CallSheet;
  /** The announcement channel. */
  readonly channelId: string;
  /** The web-app's address, for the links (from MEMBERS_URL). */
  readonly origin: string;
  readonly log: (line: string) => void;
}

const TICK_MS = 5 * 60_000;

/**
 * Posts each squad a member shared for advice (web-app Squad advice) in the announcement channel, without @here.
 * Asks the web-app every five minutes; `newShares` hands out each share once, so nothing is posted twice.
 * Returns a stop function.
 */
export function startShareBoard(client: Client, d: ShareDeps): () => void {
  let lastError = "";
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const shares = readNewShares(await d.callSheet("members", "newShares", {}));
      if (!shares) throw new Error("the web-app sent an answer Carlos cannot read");
      lastError = "";
      for (const s of shares) {
        try {
          await announce(client, d.channelId, { embeds: [shareEmbed(s, d.origin)] }, false);
          d.log(`Shared squad ${s.id}: posted.`);
        } catch (e) {
          // the share stays on the web-app; only the post is missing
          d.log(`Shared squad ${s.id} not posted: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    } catch (e) {
      const text = e instanceof Error ? e.message : String(e);
      if (text !== lastError) d.log(`Shared squads: ${text}`);
      lastError = text;
    } finally {
      busy = false;
    }
  };
  void tick();
  const timer = setInterval(() => void tick(), TICK_MS);
  return () => clearInterval(timer);
}
