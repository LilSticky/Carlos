import { SheetError } from "../sheet/sheet.js";
/** How long the web-app may stay out of reach before a watcher says so: a restart after a deployment is shorter. */
export const UNREACHABLE_PATIENCE_MS = 5 * 60_000;
/**
 * The log of a watcher that asks the web-app every few minutes. The same error is logged once until a round goes
 * through. When the web-app cannot be reached (SheetError.unreachable), as while it restarts after a deployment,
 * the next round usually works, so that is logged only when it still fails UNREACHABLE_PATIENCE_MS later.
 */
export function watchLog(log, prefix, now = Date.now) {
    let last = "";
    let outSince = null;
    return {
        ok() {
            last = "";
            outSince = null;
        },
        failed(e) {
            if (e instanceof SheetError && e.unreachable) {
                outSince ??= now();
                if (now() - outSince < UNREACHABLE_PATIENCE_MS)
                    return;
            }
            else {
                outSince = null;
            }
            const text = e instanceof Error ? e.message : String(e);
            if (text !== last)
                log(`${prefix}: ${text}`);
            last = text;
        },
    };
}
//# sourceMappingURL=watch-log.js.map