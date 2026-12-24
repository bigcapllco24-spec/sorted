// Away for a few days: one call marks a person out of every meal the cook makes in a stretch,
// and takes them back in. It only ever writes "out" notes, so the number the cook sees follows.
// Only people of the home can do it, for people of the home.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { as, freshDatabase, newPhone, refused } from "./helpers.ts";

let db: pg.Client;
const priya = newPhone(); // Sharma ghar
const rahul = newPhone(); // Sharma ghar
const anil = newPhone(); // Mehta ghar
let sharma: string;
let rid: string;
let pid: string;

const outs = async (member: string) =>
  (await db.query("select (date - private.today_ist())::int as d, meal from public.meal_notes where household_id = $1 and kind = 'out' and member_id = $2 order by date, meal", [sharma, member])).rows.map((r) => `${r.d}${r.meal[0]}`);
const away = (who: typeof priya, member: string, from: number, back: number, on = true) =>
  as(db, who, `select public.set_member_away($1, $2, private.today_ist() + ${from}, private.today_ist() + ${back}, $3) as n`, [sharma, member, on]);
const people = async (day: number, meal: string) => (await db.query(`select private.people_for($1, private.today_ist() + ${day}, $2) as n`, [sharma, meal])).rows[0].n as number;

beforeAll(async () => {
  db = await freshDatabase("sorted_member_away");
  sharma = (await as(db, priya, "select public.create_household('Sharma ghar', 'Priya') as r"))[0].r.household_id;
  await as(db, anil, "select public.create_household('Mehta ghar', 'Anil') as r");
  const code = (await as(db, priya, "select house_code from public.households where id = $1", [sharma]))[0].house_code;
  await as(db, rahul, "select public.request_join($1, 'Rahul')", [code]);
  rid = (await db.query("select id from public.members where username = 'Rahul'")).rows[0].id;
  pid = (await db.query("select id from public.members where username = 'Priya'")).rows[0].id;
  await as(db, priya, "select public.approve_member($1)", [rid]);
  await db.query("update public.households set eaters = 4 where id = $1", [sharma]);
}, 60_000);

afterAll(async () => {
  await db?.end();
});

describe("away for a few days", () => {
  it("marks every lunch and dinner from the first day to the day before they are back", async () => {
    await away(priya, rid, 1, 4);
    expect(await outs(rid)).toEqual(["1d", "1l", "2d", "2l", "3d", "3l"]);
    expect(await people(2, "dinner")).toBe(3);
    expect(await people(4, "lunch")).toBe(4); // back for the first meal of that day
  });

  it("someone already out for one meal inside the stretch is not counted twice", async () => {
    await as(db, rahul, "select public.set_member_out($1, private.today_ist() + 5, 'dinner', $2, true)", [sharma, rid]);
    await away(rahul, rid, 5, 7);
    expect((await outs(rid)).filter((x) => x === "5d")).toEqual(["5d"]);
    expect(await people(5, "dinner")).toBe(3);
  });

  it("overlapping stretches join, and one meal can be tapped back in", async () => {
    await away(priya, rid, 3, 6);
    expect(await outs(rid)).toEqual(["1d", "1l", "2d", "2l", "3d", "3l", "4d", "4l", "5d", "5l", "6d", "6l"]);
    await as(db, priya, "select public.set_member_out($1, private.today_ist() + 2, 'dinner', $2, false)", [sharma, rid]);
    expect(await people(2, "dinner")).toBe(4);
    expect(await people(2, "lunch")).toBe(3);
  });

  it("Back now takes them out of every later meal too", async () => {
    await away(priya, rid, 0, 31, false);
    expect(await outs(rid)).toEqual([]);
  });

  it("everyone away still leaves a number the cook can read", async () => {
    await away(priya, rid, 8, 10);
    await away(priya, pid, 8, 10);
    expect(await people(8, "dinner")).toBeGreaterThanOrEqual(1);
    await away(priya, rid, 8, 10, false);
    await away(priya, pid, 8, 10, false);
  });

  it("refuses a past day, a backwards stretch, more than a month, and a stranger", async () => {
    expect(await refused(db, priya, "select public.set_member_away($1, $2, private.today_ist() - 1, private.today_ist() + 2, true)", [sharma, rid])).toMatch(/passed/);
    expect(await refused(db, priya, "select public.set_member_away($1, $2, private.today_ist() + 3, private.today_ist() + 3, true)", [sharma, rid])).toMatch(/Pick the day/);
    expect(await refused(db, priya, "select public.set_member_away($1, $2, private.today_ist(), private.today_ist() + 40, true)", [sharma, rid])).toMatch(/month/);
    const aid = (await db.query("select id from public.members where username = 'Anil'")).rows[0].id;
    expect(await refused(db, priya, "select public.set_member_away($1, $2, private.today_ist() + 1, private.today_ist() + 3, true)", [sharma, aid])).toMatch(/not in this home/);
    expect(await refused(db, anil, "select public.set_member_away($1, $2, private.today_ist() + 1, private.today_ist() + 3, true)", [sharma, rid])).toBeTruthy();
    expect(await outs(rid)).toEqual([]);
  });
});
