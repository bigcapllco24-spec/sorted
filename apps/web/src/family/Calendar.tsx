// The calendar on Meals, folding like Google Calendar's: two weeks of days, all
// the days ahead when its name is tapped. This week is the top line; scrolling up inside it shows
// the weeks gone by, and a past day opens what was eaten (PastDay.tsx). "Add" puts something on any day ahead.
import { useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AwayForm, CALENDAR_DAYS } from "./Eating";
import { Chip, Icon, RowLink, Sheet } from "../components/ui";
import { addDays, askCookedAt, dayLabel, isCookDay, mealCard, mealsOfDay, mealWord, peopleFor, shortDay, sortMeals, weekStart, type HomeFacts, type Meal } from "../lib/engines";
import type { EatenRow } from "../lib/food";

/** Where the calendar was left, so coming back from a dish finds it there. */
export const restingDay: { date: string | null; open: boolean } = { date: null, open: false };

const monthOf = (d: string, month: "long" | "short" = "long") => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { month, timeZone: "UTC" });
const isPlanned = (m: { dishes: unknown[]; no_cooking?: unknown }) => m.dishes.length > 0 || !!m.no_cooking;

/** The number to cook for, on a day that has more or fewer people than usual at some meal. */
export function otherPeople(f: HomeFacts, date: string): number | null {
  const all = mealsOfDay(f, date).filter((m) => !m.no_cooking).map((m) => peopleFor(f, m)).filter((n) => n !== f.household.eaters);
  return all.length ? Math.max(...all) : null;
}

/** One week's row, as in meals.css. */
const ROW = 64;

export function Calendar({ f, day, today, eaten, onDay, onAdd }: { f: HomeFacts; day: string | null; today: string; eaten?: Map<string, EatenRow[]>; onDay: (d: string) => void; onAdd: () => void }) {
  const [open, setOpen] = useState(restingDay.open);
  const thisWeek = weekStart(today);
  const last = addDays(today, CALENDAR_DAYS - 1);
  // Back to the week of the home's first meal.
  const first = eaten?.size ? [...eaten.keys()].reduce((a, b) => (a < b ? a : b)) : today;
  const weeks: string[] = [];
  for (let w = weekStart(first); w <= last; w = addDays(w, 7)) weeks.push(w);
  const ahead = weeks.length - weeks.indexOf(thisWeek);
  const rows = open ? ahead : 2;

  // This week is the top line whenever Meals opens; the weeks gone by are above it, a scroll up.
  const box = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(thisWeek);
  const topNow = useRef(top);
  const show = (week: string) => {
    if (box.current) box.current.scrollTop = Math.max(0, weeks.indexOf(week)) * ROW;
  };
  // The weeks gone by arrive a moment later, above what is being looked at, and that stays where it is.
  useLayoutEffect(() => show(topNow.current), [weeks[0], open]);
  // A day chosen in Add, or before a dish was opened, may be further on: then its week comes into view.
  useLayoutEffect(() => {
    const at = day ? weeks.indexOf(weekStart(day)) : -1;
    if (at < 0) return;
    const from = weeks.indexOf(topNow.current);
    if (at < from) show(weeks[at]!);
    else if (at >= from + rows) show(weeks[at - rows + 1]!);
  }, [day]);
  const onScroll = () => {
    const week = weeks[Math.min(weeks.length - 1, Math.max(0, Math.round(box.current!.scrollTop / ROW)))]!;
    if (week !== topNow.current) setTop((topNow.current = week));
  };

  // The month of the chosen day or of today while they are in view, else of most of the top line.
  const inView = (d: string | null) => d !== null && d >= top && d < addDays(top, rows * 7);
  const month = monthOf(inView(day) ? day! : inView(today) ? today : addDays(top, 3));
  return (
    <section className="mcal">
      <div className="mcal-top">
        <button className="mcal-month" aria-expanded={open} aria-label={`${month}, ${open ? "show two weeks" : "show the whole month"}`} onClick={() => setOpen((restingDay.open = !open))}>
          {month}
          <svg viewBox="0 0 12 12" width="14" height="14" aria-hidden="true" className={open ? "up" : undefined}>
            <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <button className="mcal-add" onClick={onAdd}>
          <Icon name="plus" /> Add
        </button>
      </div>
      <div className="mcal-names" aria-hidden="true">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
          <span key={i}>{d}</span>
        ))}
      </div>
      <div className="mcal-weeks" ref={box} onScroll={onScroll} style={{ height: rows * ROW }}>
        {weeks.map((w) => (
          <div key={w} className="mcal-week">
            {Array.from({ length: 7 }, (_, i) => addDays(w, i)).map((d) =>
              d < today && d >= first && eaten ? (
                <PastDate key={d} d={d} on={d === day} today={today} meals={eaten.get(d) ?? []} eaters={f.household.eaters} onDay={onDay} />
              ) : (
                <Day key={d} f={f} d={d} on={d === day} today={today} out={d < today || d > last} onDay={onDay} />
              ),
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

/** A day gone by: a full dot for each meal, an empty one for a meal that wasn't cooked. */
function PastDate({ d, on, today, meals, eaters, onDay }: { d: string; on: boolean; today: string; meals: EatenRow[]; eaters: number; onDay: (d: string) => void }) {
  const others = meals.filter((m) => !m.no_cooking && m.people !== eaters).map((m) => m.people);
  const people = others.length ? Math.max(...others) : null;
  return (
    <button id={`day-${d}`} className={`mcal-d past${on ? " on" : ""}`} aria-haspopup="dialog" aria-label={`${dayLabel(d, today)} ${Number(d.slice(8))} ${monthOf(d)}, what was eaten${people ? `, for ${people}` : ""}`} onClick={() => onDay(d)}>
      <b>{Number(d.slice(8))}</b>
      <span className="mcal-dots">
        {sortMeals(meals as (EatenRow & { meal: Meal })[]).map((m) => (
          <i key={m.meal} className={m.notCooked ? undefined : "full"} />
        ))}
      </span>
      {people !== null && <span className="mcal-people">{people}</span>}
    </button>
  );
}

function Day({ f, d, on, today, out, onDay }: { f: HomeFacts; d: string; on: boolean; today: string; out: boolean; onDay: (d: string) => void }) {
  const n = Number(d.slice(8));
  if (out)
    return (
      <span className="mcal-d out" aria-hidden="true">
        <b>{n}</b>
      </span>
    );
  const meals = mealsOfDay(f, d);
  const people = otherPeople(f, d);
  const planned = meals.filter(isPlanned).length;
  // The cook is off and nothing is planned: nobody need pick anything, so it says Off.
  const off = planned === 0 && f.schedule !== null && !isCookDay(d, f.schedule);
  return (
    <button
      id={`day-${d}`}
      className={`mcal-d${on ? " on" : ""}${d === today ? " today" : ""}`}
      aria-pressed={on}
      aria-label={`${dayLabel(d, today)} ${n} ${monthOf(d)}, ${off ? "cook off" : `${planned} of ${meals.length} planned`}${people ? `, for ${people}` : ""}`}
      onClick={() => onDay(d)}
    >
      <b>{n}</b>
      <span className="mcal-dots">
        {off ? "Off" : meals.map((m) => <i key={m.meal} className={isPlanned(m) ? "full" : undefined} />)}
      </span>
      {people !== null && <span className="mcal-people">{people}</span>}
    </button>
  );
}

/** Add something to any day: the day and the meal first, then what. */
export function AddSheet({ f, from, now, onDay, onWho, onClose }: { f: HomeFacts; from: string; now: Date; onDay: (d: string) => void; onWho: (date: string, meal: Meal) => void; onClose: () => void }) {
  const nav = useNavigate();
  const [today] = useState(() => new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10));
  const canAdd = (d: string) => mealsOfDay(f, d).filter((m) => !mealCard(f, m, now).locked && (d !== today || now < askCookedAt(m, f.schedule)));
  const days = Array.from({ length: CALENDAR_DAYS }, (_, i) => addDays(today, i)).filter((d) => canAdd(d).length);
  const [day, setDay] = useState(days.includes(from) ? from : days[0]!);
  const meals = canAdd(day);
  const [wish, setWish] = useState<Meal | null>(null);
  const meal = meals.find((m) => m.meal === wish)?.meal ?? (meals.find((m) => !isPlanned(m)) ?? meals.at(-1)!).meal;
  const [away, setAway] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const on = row.current?.querySelector<HTMLElement>(".on");
    if (on && row.current) row.current.scrollLeft = on.offsetLeft - row.current.offsetLeft - 60;
  }, [away]);
  if (away)
    return (
      <Sheet onClose={onClose}>
        <h3>Away for a few days</h3>
        <AwayForm f={f} from={day} onSaved={onClose} />
      </Sheet>
    );
  const chosen = meals.find((m) => m.meal === meal)!;
  return (
    <Sheet onClose={onClose}>
      <h3>Add to {dayLabel(day, today) === "today" || dayLabel(day, today) === "tomorrow" ? dayLabel(day, today) : `${dayLabel(day, today)} ${Number(day.slice(8))} ${monthOf(day)}`}</h3>
      <div className="days" role="group" aria-label="Day" ref={row}>
        {days.map((d) => (
          <button key={d} className={`day${d === day ? " on" : ""}`} aria-pressed={d === day} onClick={() => setDay(d)}>
            <div className="d">{d === today ? "Today" : Number(d.slice(8)) === 1 ? monthOf(d, "short") : shortDay(d)}</div>
            <div className="n">{Number(d.slice(8))}</div>
          </button>
        ))}
      </div>
      {meals.length > 1 && (
        <div className="chips" role="group" aria-label="Meal">
          {meals.map((m) => (
            <Chip key={m.meal} on={m.meal === meal} onClick={() => setWish(m.meal)}>
              {mealWord(m.meal)}
            </Chip>
          ))}
        </div>
      )}
      <div>
        <RowLink
          title="A dish"
          sub={chosen.dishes.length ? `Now: ${chosen.dishes.map((d) => d.name).join(", ")}` : undefined}
          onClick={() => {
            onDay(day);
            nav(`/pick/${day}/${meal}`);
          }}
        />
        <RowLink
          title="Guests, or someone not eating"
          sub={`Cooking for ${peopleFor(f, chosen)}`}
          onClick={() => {
            onDay(day);
            onWho(day, meal);
          }}
        />
        <RowLink title="Away for a few days" onClick={() => setAway(true)} />
      </div>
    </Sheet>
  );
}
