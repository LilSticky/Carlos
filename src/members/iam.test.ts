import { describe, expect, it } from "vitest";
import { SheetError } from "../sheet/sheet.js";
import { LinkStore, openMemoryDatabase } from "../storage/link-store.js";
import { assignName, claimName, type IamDeps } from "./iam.js";

function deps(over: Partial<IamDeps> = {}): IamDeps & { links: LinkStore } {
  return { names: async () => ["Alpha", "Bravo"], links: new LinkStore(openMemoryDatabase()), now: () => new Date(0), ...over } as IamDeps & {
    links: LinkStore;
  };
}

describe("claimName", () => {
  it("links the name as the sheet writes it", async () => {
    const d = deps();
    expect(await claimName("1", "alpha", d)).toEqual({ kind: "linked", member: "Alpha" });
    expect(d.links.memberOf("1")).toBe("Alpha");
    expect(await claimName("1", "Alpha", d)).toEqual({ kind: "unchanged", member: "Alpha" });
  });

  it("keeps a linked account on its name: switching is for officers", async () => {
    const d = deps();
    await claimName("1", "Alpha", d);
    expect(await claimName("1", "Bravo", d)).toEqual({ kind: "locked", member: "Alpha" });
    expect(d.links.memberOf("1")).toBe("Alpha");
    expect(await assignName("1", "Bravo", d)).toEqual({ kind: "linked", member: "Bravo" });
  });

  it("lets an account pick a new name once its linked name has left the member list", async () => {
    let names = ["Alpha", "Bravo"];
    const d = deps({ names: async () => names });
    await claimName("1", "Alpha", d);
    names = ["Alpha2", "Bravo"];
    expect(await claimName("1", "Alpha2", d)).toEqual({ kind: "linked", member: "Alpha2" });
  });

  it("refuses a name that is not on the member list", async () => {
    expect(await claimName("1", " Charlie ", deps())).toEqual({ kind: "unknown", typed: "Charlie" });
  });

  it("leaves a name that another account holds to that account", async () => {
    const d = deps();
    await claimName("1", "Alpha", d);
    expect(await claimName("2", "Alpha", d)).toEqual({ kind: "taken", member: "Alpha" });
    expect(d.links.memberOf("2")).toBeUndefined();
  });

  it("leaves the names of R4 and R5 to an officer, and links nobody when it cannot tell", async () => {
    const d = deps({ officers: async () => ["Alpha"] });
    expect(await claimName("1", "alpha", d)).toEqual({ kind: "officer-name", member: "Alpha" });
    expect(d.links.memberOf("1")).toBeUndefined();
    expect(await claimName("1", "Bravo", d)).toEqual({ kind: "linked", member: "Bravo" });
    expect(await assignName("2", "Alpha", d)).toEqual({ kind: "linked", member: "Alpha" });
    expect(await claimName("2", "Alpha", d)).toEqual({ kind: "unchanged", member: "Alpha" });
    const down = deps({ officers: async () => { throw new SheetError("did not answer"); } });
    expect(await claimName("1", "Bravo", down)).toEqual({ kind: "failed", error: "did not answer" });
  });

  it("waits for an officer when the account needs approval, and links nothing yet", async () => {
    const d = deps({ needsApproval: async (id) => id === "1" });
    expect(await claimName("1", "alpha", d)).toEqual({ kind: "pending", member: "Alpha" });
    expect(d.links.memberOf("1")).toBeUndefined();
    expect(await claimName("2", "Bravo", d)).toEqual({ kind: "linked", member: "Bravo" });
    expect(await claimName("1", "Bravo", d)).toEqual({ kind: "taken", member: "Bravo" });
  });

  it("sends a new link to the web-app too, and keeps it in Carlos when the web-app fails", async () => {
    const sent: string[] = [];
    const d = deps({ mirror: async (id, member) => void sent.push(`${id}=${member}`) });
    await claimName("1", "alpha", d);
    await claimName("1", "Alpha", d);
    expect(sent).toEqual(["1=Alpha"]);
    const failing = deps({ mirror: async () => { throw new Error("down"); } });
    expect(await claimName("2", "Bravo", failing)).toEqual({ kind: "linked", member: "Bravo" });
    expect(failing.links.memberOf("2")).toBe("Bravo");
  });

  it("passes on why the sheet could not be asked", async () => {
    const d = deps({ names: async () => { throw new SheetError("did not answer"); } });
    expect(await claimName("1", "Alpha", d)).toEqual({ kind: "failed", error: "did not answer" });
  });
});

describe("assignName", () => {
  it("lets an officer move a name to another account", async () => {
    const d = deps();
    await claimName("1", "Alpha", d);
    expect(await assignName("2", "alpha", d)).toEqual({ kind: "linked", member: "Alpha" });
    expect(d.links.memberOf("1")).toBeUndefined();
    expect(d.links.memberOf("2")).toBe("Alpha");
  });

  it("takes the name from the old account in the web-app too", async () => {
    const sent: string[] = [];
    const d = deps({
      mirror: async (id, member) => void sent.push(`link ${id}=${member}`),
      unmirror: async (id) => void sent.push(`unlink ${id}`),
    });
    await claimName("111111111111111111", "Alpha", d);
    sent.length = 0;
    await assignName("222222222222222222", "alpha", d);
    expect(sent).toEqual(["unlink 111111111111111111", "link 222222222222222222=Alpha"]);
    sent.length = 0;
    await assignName("333333333333333333", "Bravo", d);
    expect(sent).toEqual(["link 333333333333333333=Bravo"]);
  });
});
