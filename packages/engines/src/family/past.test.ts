import { describe, expect, it } from "vitest";
import { pastDayCalories, pastNoCooking } from "./past.ts";

const meal = (kcal: number[], more = {}) => ({ no_cooking: null, notCooked: false, kcal, ...more });

describe("a past day's calories", () => {
  it("adds up the dishes, and the total is the sum of what is shown", () => {
    expect(pastDayCalories([meal([268, 259]), meal([281, 374])])).toEqual({ each: [530, 660], total: 1190, whole: true });
  });
  it("leaves out a meal eaten out or not cooked, and says the total isn't the whole day", () => {
    expect(pastDayCalories([meal([], { no_cooking: "eating_out" }), meal([500])])).toEqual({ each: [null, 500], total: 500, whole: false });
    expect(pastDayCalories([meal([200], { notCooked: true }), meal([500])])).toEqual({ each: [null, 500], total: 500, whole: false });
  });
  it("gives no total when a dish that was eaten can't be counted, or when nothing was eaten", () => {
    expect(pastDayCalories([meal([200, 0]), meal([500])])).toEqual({ each: [null, 500], total: null, whole: false });
    expect(pastDayCalories([meal([200], { notCooked: true }), meal([], { no_cooking: "away" })]).total).toBeNull();
  });
  it("doesn't repeat the number of a single meal", () => {
    expect(pastDayCalories([meal([480])])).toEqual({ each: [480], total: null, whole: true });
  });
  it("speaks of the past", () => expect(pastNoCooking("eating_out")).toBe("Ate out"));
});
