import { SheetError } from "../sheet/sheet.js";

/** How long the web-app may stay out of reach before a watcher says so: a restart after a deployment is shorter. */
export const UNREACHABLE_PATIENCE_MS = 5 * 60_000;

export interface WatchLog {
  /** The round went through: the next failure is news again. */
  ok(): void;
  /** The round failed: logs it once, not every round, and an unreachable web-app only once it lasts. */
  failed(e: unknown): void;
}

/**
 * The log of a watcher that asks the web-app every few minutes. The same error is logged once until a round goes
 * through. When the web-app cannot be reached (SheetError.unreachable), as while it restarts after a deployment,
 * the next round usually works, so that is logged only when it still fails UNREACHABLE_PATIENCE_MS later.
 */
export function watchLog(log: (line: string) => void, prefix: string, now: () => number = Date.now): WatchLog {
  let last = "";
  let outSince: number | null = null;
  return {
    ok() {
      last = "";
      outSince = null;
    },
    failed(e) {
      if (e instanceof SheetError && e.unreachable) {
        outSince ??= now();
        if (now() - outSince < UNREACHABLE_PATIENCE_MS) return;
      } else {
        outSince = null;
      }
      const text = e instanceof Error ? e.message : String(e);
      if (text !== last) log(`${prefix}: ${text}`);
      last = text;
    },
  };
}
