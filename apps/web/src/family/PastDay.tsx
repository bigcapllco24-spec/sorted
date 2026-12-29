// A day that has gone by, tapped in the calendar on Meals: what was eaten and the calories, in a
// pop-up (asked for by Big Caps, 29 Dec). Nothing here can be changed.
import { mealName } from "./common";
import { Plates } from "../components/Plate";
import { Sheet } from "../components/ui";
import { dayName, mealWord, pastDayCalories, pastNoCooking, sortMeals, type HomeFacts, type Meal } from "../lib/engines";
import { pastPlates, useFood, type EatenRow } from "../lib/food";

export function PastDay({ f, date, meals: rows, onClose }: { f: HomeFacts; date: string; meals: EatenRow[]; onClose: () => void }) {
  const read = useFood(f.household.id);
  const food = read.data;
  const meals = sortMeals(rows as (EatenRow & { meal: Meal })[]);
  const { each, total, whole } = pastDayCalories(meals.map((m) => ({ ...m, kcal: food ? pastPlates(food, m, m.people).map((p) => p.kcal) : [] })));
  return (
    <Sheet onClose={onClose}>
      <div className="past-day">
        <h3>
          {dayName(date)}, {new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "UTC" })}
        </h3>
        {!meals.length && <p className="muted">Nothing was planned</p>}
        {meals.map((m, i) => (
          <div key={m.meal} className="meal-line">
            <span className="ml-plates">{m.no_cooking ? <span className="no-plate" /> : <Plates names={m.dishes.map((d) => d.name).slice(0, 2)} size={42} />}</span>
            <span className="ml-text">
              <b>{m.no_cooking ? pastNoCooking(m.no_cooking) : mealName(m)}</b>
              <span>
                {mealWord(m.meal)}
                {!m.no_cooking && m.notCooked ? ", not cooked" : ""}
              </span>
            </span>
            {!m.no_cooking && m.people !== f.household.eaters && <span className="guest-tag">For {m.people}</span>}
            {each[i] !== null && <Calories n={each[i]!} />}
          </div>
        ))}
        {!food && !read.isError && <p className="muted">Adding up the calories</p>}
        {total !== null && (
          <div className="past-total">
            <span className="ml-text">
              <b>{whole ? "Whole day" : "Cooked at home"}</b>
              <span>About, for one person</span>
            </span>
            <Calories n={total} />
          </div>
        )}
        {total === null && each.some((n) => n !== null) && <p className="muted">About, for one person</p>}
      </div>
    </Sheet>
  );
}

const Calories = ({ n }: { n: number }) => (
  <span className="past-cal num">
    <b>{n.toLocaleString("en-IN")}</b>
    calories
  </span>
);
