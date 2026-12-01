import { describe, expect, it } from "vitest";
import { capped, heroSkillField, nextSkills, readBattleSkills, readSkillPage, skillFields, skillLevels, skillName, starCap, type SkillHero } from "./skills.js";

// a Warlock squad as the guides build it; levels as on the Skill tab: auto/active/ultimate/passive/support
const squad: SkillHero[] = [
  { hero: "Ulfrid", stars: 10, skillPage: "8/8/8/8/1" },
  { hero: "Billy", stars: 10, skillPage: "10/10/10/10/1" },
  { hero: "Annie", stars: 10, skillPage: "6/7/12/6/1" },
  { hero: "Joker", stars: 10, skillPage: "10/10/10/10/1" },
  { hero: "Nicole", stars: 10, skillPage: "10/10/10/10/1" },
];

describe("hero skills", () => {
  it("reads the Skill tab in its places: auto attack, active, ultimate, passive, support", () => {
    expect(readSkillPage("6/12/11/5/1")).toEqual({ auto: 6, active: 12, ultimate: 11, passive: 5, support: 1 });
    expect(readSkillPage("10/15/10/10")).toBeUndefined(); // a battle report: slots unknown
    expect(skillName("Annie", "ultimate")).toBe("Candy Jar");
    expect(skillName("Claire (Advanced)", "auto")).toBe("Holy Banner");
  });

  it("knows the highest level the stars allow", () => {
    expect(starCap(5)).toBe(8);
    expect(starCap(6)).toBe(10);
    expect(starCap(8)).toBe(20);
    expect(starCap(10)).toBe(30);
    expect(starCap(3)).toBeUndefined();
  });

  it("brings every skill to Lv 10 first, the main damage dealer first, tanks keeping their auto attack back", () => {
    const steps = nextSkills(squad, 20);
    // Annie (main damage dealer) first, in her order: Candy Jar is past 10, so Surprise Gift, Charged Gummies, Candy
    expect(steps.slice(0, 3).map((s) => `${s.hero} ${s.name} ${s.from}->${s.to}`)).toEqual([
      "Annie Surprise Gift 7->10",
      "Annie Charged Gummies 6->10",
      "Annie Candy 6->10",
    ]);
    // then Ulfrid, the main tank, without Sharp Claw (his auto attack); support skills have one level and are done
    expect(steps.slice(3, 6).map((s) => s.name)).toEqual(["Lunar Howl", "Wolf Bloodline", "Throat Bite"]);
    expect(steps.some((s) => s.name === "Sharp Claw" && s.to === 10)).toBe(false);
    expect(steps.some((s) => s.slot === "support")).toBe(false);
    // then the damage dealers' key skills to Lv 30
    expect(steps.find((s) => s.to === 30)).toMatchObject({ hero: "Annie", name: "Candy Jar", from: 12, to: 30 });
  });

  it("goes for the key skills of damage dealers before the support and the tanks", () => {
    const done = squad.map((x) => ({ ...x, skillPage: "10/10/10/10/1" }));
    const steps = nextSkills(done, 6);
    expect(steps.map((s) => `${s.hero} ${s.name}`)).toEqual([
      "Annie Candy Jar", "Annie Surprise Gift", "Joker Joker Ace", "Joker Deal Cards", "Annie Charged Gummies", "Annie Candy",
    ]);
  });

  it("stops at the level the stars allow and says so", () => {
    const low: SkillHero = { hero: "Annie", stars: 5, skillPage: "8/8/8/8/0" };
    expect(nextSkills([low])).toEqual([]);
    expect(capped(low)).toBe(true);
    expect(heroSkillField(low).value).toMatch(/more stars before more skill levels/);
  });

  it("uses battle report levels without a Skill tab, in the same places, and asks for the Skill tab", () => {
    const x: SkillHero = { hero: "Joker", stars: 9, skills: "10/15/10/10", skillsSeen: "2026-11-25" };
    expect(skillLevels(x)).toEqual({ levels: { auto: 10, active: 15, ultimate: 10, passive: 10 }, source: "battle" });
    const f = heroSkillField(x);
    expect(f.name).toBe("Joker · Carry · 9★");
    expect(f.value.split("\n")[0]).toBe("1. Joker Ace (ultimate) · Lv **10**");
    expect(f.value.split("\n")[4]).toBe("5. Tenacity (support) · Lv **1**");
    expect(f.value).toMatch(/Levels from battle reports \(2026-11-25\): the Skill tab from the Hero roster is more exact/);
    // the support level is not in a battle report, so it is not advised
    expect(nextSkills([x], 20).some((s) => s.slot === "support")).toBe(false);
    expect(nextSkills([x], 1)[0]).toMatchObject({ name: "Joker Ace", from: 10, to: 25 });
    expect(heroSkillField({ hero: "Joker", stars: 9 }).value).toMatch(/No skill levels seen yet: open this hero from the Hero roster/);
  });

  it("prefers the Skill tab and takes a later battle report only where it shows more", () => {
    const base = { hero: "Cynthia", stars: 8, skillPage: "6/12/11/5/1", skillPageSeen: "2026-11-24" };
    // an older or misread report does not change the Skill tab
    expect(skillLevels({ ...base, skills: "6/12/11/5", skillsSeen: "2026-11-25" })?.source).toBe("page");
    expect(skillLevels({ ...base, skills: "9/12/1/5", skillsSeen: "2026-11-25" })?.levels).toMatchObject({ auto: 9, ultimate: 11 });
    expect(skillLevels({ ...base, skills: "9/15/11/5", skillsSeen: "2026-11-20" })?.source).toBe("page");
    const later = skillLevels({ ...base, skills: "6/15/11/5", skillsSeen: "2026-11-28" });
    expect(later).toEqual({ levels: { auto: 6, active: 15, ultimate: 11, passive: 5, support: 1 }, source: "both" });
    expect(readBattleSkills("140/140/140/140")).toBeUndefined();
    expect(readBattleSkills("0/0/0/0")).toBeUndefined();
  });

  it("shows the support skill as locked below 8 stars and as done from 8 stars, never as a step", () => {
    const young: SkillHero = { hero: "Annie", stars: 7, skillPage: "10/10/10/10/1" };
    expect(nextSkills([young], 10).some((s) => s.slot === "support")).toBe(false);
    expect(heroSkillField(young).value).toMatch(/Tenacity \(support\) · unlocks at 8★/);
    expect(heroSkillField({ ...young, stars: 8 }).value).toMatch(/Tenacity \(support\) · Lv \*\*1\*\*$/m);
  });

  it("builds the page: what to level next, then each hero in lead order", () => {
    const fields = skillFields(squad);
    expect(fields[0]!.name).toBe("Level next");
    expect(fields.slice(1).map((f) => f.name.split(" · ")[0])).toEqual(["Annie", "Joker", "Ulfrid", "Billy", "Nicole"]);
  });
});
