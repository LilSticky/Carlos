import { describe, expect, it } from "vitest";
import { SheetError } from "../sheet/sheet.js";
import { UNREACHABLE_PATIENCE_MS, watchLog } from "./watch-log.js";

const restarting = () => new SheetError("The alliance web-app cannot be reached right now (HTTP 405).", false, undefined, true);

function setup() {
  const lines: string[] = [];
  let t = 0;
  const log = watchLog((l) => lines.push(l), "Recorder uploads not posted", () => t);
  return { lines, log, wait: (ms: number) => (t += ms) };
}

describe("watchLog", () => {
  it("logs the same error once until a round goes through", () => {
    const { lines, log } = setup();
    log.failed(new Error("no channel"));
    log.failed(new Error("no channel"));
    expect(lines).toEqual(["Recorder uploads not posted: no channel"]);
    log.ok();
    log.failed(new Error("no channel"));
    expect(lines).toHaveLength(2);
  });

  it("stays quiet while the web-app restarts", () => {
    const { lines, log, wait } = setup();
    log.failed(restarting());
    wait(2 * 60_000);
    log.failed(restarting());
    log.ok();
    expect(lines).toEqual([]);
  });

  it("says so when the web-app stays out of reach", () => {
    const { lines, log, wait } = setup();
    log.failed(restarting());
    wait(UNREACHABLE_PATIENCE_MS);
    log.failed(restarting());
    log.failed(restarting());
    expect(lines).toEqual(["Recorder uploads not posted: The alliance web-app cannot be reached right now (HTTP 405)."]);
  });

  it("counts the time out of reach afresh after a round went through", () => {
    const { lines, log, wait } = setup();
    log.failed(restarting());
    wait(UNREACHABLE_PATIENCE_MS - 1);
    log.ok();
    log.failed(restarting());
    wait(2);
    log.failed(restarting());
    expect(lines).toEqual([]);
  });
});
