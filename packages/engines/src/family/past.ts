// A day that has gone by, as the pop-up on the calendar says it: each meal's calories for one
// person, and the day's. Only food that was eaten at home counts.
import type { NoCooking } from "../../../shared/src/index.ts";

export interface PastMealSum {
  no_cooking: NoCooking | null;
  notCooked: boolean;
  /** One plate's calories, dish by dish; 0 when Sorted doesn't know what is in it. */
  kcal: number[];
}

const near10 = (n: number) => Math.round(n / 10) * 10;

/** Eaten as far as anyone said: it was planned, and nobody said it wasn't cooked. */
export const wasEaten = (m: Pick<PastMealSum, "no_cooking" | "notCooked">) => !m.no_cooking && !m.notCooked;

/** Calories per meal (null: not eaten at home, or a dish we can't count), and the day's total. */
export function pastDayCalories(meals: PastMealSum[]): { each: (number | null)[]; total: number | null; whole: boolean } {
  const each = meals.map((m) => (wasEaten(m) && m.kcal.length && m.kcal.every((k) => k > 0) ? near10(m.kcal.reduce((a, b) => a + b, 0)) : null));
  const known = each.filter((k) => k !== null);
  // A dish that can't be counted would make the total too low, so then there is none.
  const unsure = meals.some((m, i) => wasEaten(m) && each[i] === null);
  return { each, total: known.length && meals.length > 1 && !unsure ? known.reduce((a, b) => a + b, 0) : null, whole: known.length === meals.length };
}

/** What a meal without cooking was, said afterwards. */
export const pastNoCooking = (n: NoCooking) => (n === "eating_out" ? "Ate out" : n === "away" ? "Away" : n === "family_cooks" ? "We cooked" : "No cooking");
