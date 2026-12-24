import { describe, expect, it } from "vitest";
import { addDays, dayName } from "../days/days.ts";
import { D, sharma } from "../meals/fixtures.ts";
import { awayStretches, awayWords } from "./week.ts";

describe("away for a few days", () => {
  const out = (member_id: string, by: string, date: string, meal: "lunch" | "dinner") => ({ id: `${member_id}${date}${meal}`, date, meal, kind: "out" as const, count: 1, member_id, by });
  const home = (notes: ReturnType<typeof out>[]) => ({ ...sharma(), members: [{ id: "M1", name: "priya" }, { id: "M2", name: "rohan" }], notes });

  it("reads a stretch from the out notes: every meal, two or more days running", () => {
    const notes = [D(18), D(19), D(20)].flatMap((d) => [out("M2", "rohan", d, "lunch"), out("M2", "rohan", d, "dinner")]);
    const [a, ...rest] = awayStretches(home(notes), D(17));
    expect(rest).toEqual([]);
    expect(a).toMatchObject({ member_id: "M2", from: D(18), until: D(20), open: false });
    expect(awayWords(a!, "M1", dayName)).toBe("Rohan is away till Sunday");
    expect(awayWords(a!, "M2", dayName)).toBe("You are away till Sunday");
  });

  it("one day out, or out for only one of the day's meals, is not a stretch", () => {
    expect(awayStretches(home([out("M2", "rohan", D(18), "lunch"), out("M2", "rohan", D(18), "dinner")]), D(17))).toEqual([]);
    expect(awayStretches(home([D(18), D(19)].map((d) => out("M2", "rohan", d, "dinner"))), D(17))).toEqual([]);
  });

  it("a stretch that runs past what the app can see has no last day to name", () => {
    const notes = Array.from({ length: 11 }, (_, i) => addDays(D(17), i)).flatMap((d) => [out("M2", "rohan", d, "lunch"), out("M2", "rohan", d, "dinner")]);
    const [a] = awayStretches(home(notes), D(17));
    expect(a).toMatchObject({ open: true });
    expect(awayWords(a!, null, dayName)).toBe("Rohan is away");
  });
});
