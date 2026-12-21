// A clear Approve for the food (approved mockup, 21 Dec). Today shows Sorted's suggestion for the
// day being planned in full, with one Approve. Anyone in the home can approve; once approved,
// only that person changes it, and anyone else asks them (the database checks this too). If
// nobody approves before the cook's visit, the cook still gets the suggestion.
import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plate } from "../components/Plate";
import { ErrorNote } from "../components/ui";
import { checkDeadline, cookCanCheck, dayName, whenLabel, type ChangeRequest, type DayCards, type HomeFacts, type MealRow } from "../lib/engines";
import { capital, useRun } from "./common";
import { amountOf } from "./Tomorrow";

const NO_COOKING: Record<string, string> = { eating_out: "Eating out", away: "Away", cook_leave: "Cook on leave", family_cooks: "We cook" };

// The day's own name, as in the headline above: "Approve Tuesday's food".
function dayWord(date: string, _now: Date) {
  return dayName(date);
}

function mealLine(m: MealRow) {
  return m.no_cooking ? NO_COOKING[m.no_cooking] ?? "No cooking" : m.dishes.map((d) => capital(d.name)).join(", ");
}

/** Requests to change food you approved, and your own asks still waiting. */
function ChangeAsks({ f }: { f: HomeFacts }) {
  const { run, busy, error, toast } = useRun();
  const me = f.me?.id;
  const open = (f.change_requests ?? []).filter((r) => r.status === "open");
  const mine = open.filter((r) => r.ask_to_id === me);
  const waiting = open.filter((r) => r.asked_by_id === me);
  // The toast stays after the last request is answered, so "Changed" still shows.
  if (!mine.length && !waiting.length) return toast.node;
  const now = new Date();
  const current = (r: ChangeRequest) => f.meals.find((m) => m.date === r.date && m.meal === r.meal);
  const to = (r: ChangeRequest) => (r.no_cooking ? NO_COOKING[r.no_cooking] ?? "No cooking" : r.names.map(capital).join(", "));
  return (
    <>
      {mine.map((r) => {
        const m = current(r);
        const deadline = f.schedule ? checkDeadline(r.date, f.schedule) : null;
        const when = `${dayWord(r.date, now)} ${r.meal}`;
        return (
          <div key={r.id} className="card ask approve-card">
            <h3>{capital(r.asked_by ?? "Someone")} wants a change</h3>
            <span className="small">
              <b>{capital(when)}</b>
              {deadline && deadline > now ? ` · ${capital(f.cook?.name ?? "your cook")} checks it ${whenLabel(deadline)}` : ""}
            </span>
            <div className="approve-meal">
              <span className="mk">From</span>
              <span className="name">{m ? mealLine(m) : "Nothing yet"}</span>
            </div>
            <div className="approve-meal">
              <span className="mk">To</span>
              <span className="name">{to(r)}</span>
            </div>
            <button className="btn" disabled={busy} onClick={() => run("decide_meal_change", { p_request: r.id, p_allow: true }, `Changed ${when}`)}>
              Allow the change
            </button>
            <button className="btn ghost" disabled={busy} onClick={() => run("decide_meal_change", { p_request: r.id, p_allow: false }, `Kept ${m ? mealLine(m) : "it"}`)}>
              Keep {m ? mealLine(m) : "it as it is"}
            </button>
          </div>
        );
      })}
      {waiting.map((r) => (
        <div key={r.id} className="note">
          Waiting for {capital(r.ask_to ?? "them")} to OK your change to {dayWord(r.date, now)}'s {r.meal}: {to(r)}.
        </div>
      ))}
      <ErrorNote error={error} />
      {toast.node}
    </>
  );
}

/** The day's meals, in full: plate, dish and rough amounts. */
function Meals({ f, day }: { f: HomeFacts; day: DayCards }) {
  return (
    <>
      {day.cards.map(({ meal: m }) => {
        const people = m.people ?? f.household.eaters;
        return (
          <div key={m.meal} className="approve-meal">
            <span className="mk">
              {m.meal} · for {people}
            </span>
            {m.no_cooking ? (
              <span className="name">{NO_COOKING[m.no_cooking] ?? "No cooking"}</span>
            ) : m.dishes.length ? (
              m.dishes.map((d) => {
                const amt = amountOf(m, d, people);
                return (
                  <div key={d.position} className="row tdish">
                    <Plate name={d.name} size={40} />
                    <div className="grow stack tight">
                      <span className="name">{capital(d.name)}</span>
                      {amt && <span className="small muted">About {amt}</span>}
                    </div>
                  </div>
                );
              })
            ) : (
              <Link to={`/pick/${day.date}/${m.meal}`}>Pick {m.meal}</Link>
            )}
          </div>
        );
      })}
    </>
  );
}

export function ApproveFood({ f, days }: { f: HomeFacts; days: DayCards[] }) {
  const nav = useNavigate();
  const { run, busy, error, toast } = useRun();
  const now = new Date();
  const cook = capital(f.cook?.name ?? "your cook");
  const open = days.filter((d) => d.cards.some((c) => c.meal.suggested));
  const me = f.me?.id;

  let body: ReactNode = null;
  if (open.length) {
    const first = open[0]!;
    const name = dayWord(first.date, now);
    const hers = cookCanCheck(f, first.date, now);
    const deadline = f.schedule ? checkDeadline(first.date, f.schedule) : null;
    async function approve() {
      if (!(await run("confirm_day", { p_household: f.household.id, p_date: first.date }, `${name} approved`))) return;
      // A day the cook can't check: tick what's at home, and the rest goes in the cart.
      if (!hers) nav(`/tomorrow/${first.date}/needs`);
    }
    body = (
      <>
        {open.length > 1 && <h3>Approve your first two days</h3>}
        <div className="card ask approve-card">
          <span>
            <b>
              {open.length > 1 ? "1. " : ""}
              {name}
            </b>{" "}
            <span className="pill">{hers ? `${cook} checks` : "you check"}</span>
          </span>
          <span className="small">{hers && deadline ? `Suggested by Sorted · ${cook} checks it ${whenLabel(deadline)}` : "Suggested by Sorted · after you approve, tick what's at home"}</span>
          <Meals f={f} day={first} />
          <button className="btn" disabled={busy} onClick={approve}>
            Approve {name}
          </button>
          <Link className="btn ghost" to={`/tomorrow/${first.date}`}>
            Change a dish
          </Link>
        </div>
        {open.slice(1).map((d, k) => (
          <div key={d.date} className="card approve-next">
            <span>
              <b>
                {k + 2}. {dayWord(d.date, now)}
              </b>{" "}
              <span className="pill">{cookCanCheck(f, d.date, now) ? `${cook} checks` : "you check"}</span>
            </span>
            <span className="small muted">{d.cards.map((c) => mealLine(c.meal)).filter(Boolean).join(" · ")}</span>
          </div>
        ))}
      </>
    );
  } else {
    // Nothing waiting: the day just planned, approved, until the cook checks it.
    const last = days[days.length - 1];
    const planned = last?.cards.filter((c) => c.meal.dishes.length || c.meal.no_cooking) ?? [];
    const by = [...new Set(planned.map((c) => c.meal.picked_by).filter(Boolean))] as string[];
    if (last && planned.length && by.length && planned.every((c) => !c.meal.checked_at && !c.meal.suggested)) {
      const name = dayWord(last.date, now);
      const deadline = f.schedule && cookCanCheck(f, last.date, now) ? checkDeadline(last.date, f.schedule) : null;
      const mineAll = planned.every((c) => c.meal.picked_by_id === me);
      body = (
        <div className="card approved">
          <span className="tick" aria-hidden="true">
            ✓
          </span>
          <div className="grow stack tight">
            <b>{name} approved</b>
            <span className="small muted">
              by {by.map(capital).join(" and ")}
              {deadline ? ` · ${cook} checks it ${whenLabel(deadline)}` : ""}
            </span>
            {mineAll && (
              <button className="link" disabled={busy} onClick={() => run("unapprove_day", { p_household: f.household.id, p_date: last.date }, `${name} is a suggestion again`)}>
                Undo
              </button>
            )}
          </div>
        </div>
      );
    }
  }
  return (
    <>
      <ChangeAsks f={f} />
      {body}
      <ErrorNote error={error} />
      {toast.node}
    </>
  );
}
