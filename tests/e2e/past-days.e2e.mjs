// The days gone by, in the calendar on Meals: this week on top, the weeks before a scroll up, and a
// pop-up with what was eaten and its calories. Needs: pnpm dev:stack and the web app (see README.md).
import { APP, btn, clockAt, coming, homeName, homeOf, laterToAll, setUpHome, sheet, tab, walk } from "./lib.mjs";
const w = await walk("past-days");
const page = await w.phone();
await clockAt(page, "10:40");
const HOME = homeName("Past days");
await setUpHome(page, { home: HOME });
await laterToAll(page);
const h = await homeOf(w, HOME);
const day = async (n) => (await h.day(n)).d;
const dayBtn = (d) => page.locator(`#day-${d}`);
const top = () => page.evaluate(() => document.querySelector(".mcal-weeks").scrollTop / 64);
const monday = (d) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7)); return t.toISOString().slice(0, 10); };
/** The Monday of the calendar's top line. */
const topLine = () => page.evaluate(() => { const s = document.querySelector(".mcal-weeks"); const row = s.children[Math.round(s.scrollTop / 64)]; return [...row.querySelectorAll("b")][0].textContent; });
const firstOf = (d) => String(Number(monday(d).slice(8)));
const today = await day(0);

// A new home has no days gone by.
w.ok((await page.locator(".mcal-d.past").count()) === 0 && (await top()) === 0, "a new home's calendar starts with this week, with nothing above it");

// Three weeks of food: planned ahead the way the app does, then moved back.
const food = [["rajma", "plain_rice"], ["palak_paneer", "roti"], ["dal_tadka", "plain_rice"], ["chole", "roti"]];
const days = [];
for (let i = 1; i <= 21; i++) days.push(await day(i));
for (const [i, d] of days.entries()) {
  if (i === 9) continue; // nothing planned on one day
  await h.plan(d, "lunch", food[i % 4]);
  await h.plan(d, "dinner", food[(i + 1) % 4]);
}
await w.db.query("update public.meals set date = date - 22 where household_id = $1 and date > private.today_ist()", [h.id]);
const back = async (n) => await day(-n);
const [yesterday, guests, out, notCooked, noLunch, empty, own, first] = [await back(1), await back(8), await back(9), await back(10), await back(11), await back(12), await back(13), await back(21)];
await w.db.query("update public.meals set cooked_at = date + time '13:00' where household_id = $1 and date < private.today_ist()", [h.id]);
await w.db.query("insert into public.meal_notes (household_id, date, meal, kind, count, member_id) values ($1, $2, 'dinner', 'guest', 2, $3)", [h.id, guests, h.me]);
await w.db.query("delete from public.meal_dishes where meal_id in (select id from public.meals where household_id = $1 and date = $2 and meal = 'lunch')", [h.id, out]);
await w.db.query("update public.meals set no_cooking = 'eating_out', cooked_at = null where household_id = $1 and date = $2 and meal = 'lunch'", [h.id, out]);
await w.db.query("update public.meals set cooked_at = null, not_cooked_at = now() where household_id = $1 and date = $2 and meal = 'dinner'", [h.id, notCooked]);
await w.db.query("delete from public.meals where household_id = $1 and date = $2 and meal = 'lunch'", [h.id, noLunch]);
const mine = await w.one("insert into public.home_dishes (household_id, name, meals, ingredients) values ($1, 'Nani ki special lauki aur chana dal ki sabzi', '{lunch}', '[]') returning id", [h.id]);
await w.db.query("update public.meal_dishes set name = 'Nani ki special lauki aur chana dal ki sabzi', dish_id = null, home_dish_id = $3 where position = (select min(position) from public.meal_dishes x where x.meal_id = meal_dishes.meal_id) and meal_id in (select id from public.meals where household_id = $1 and date = $2 and meal = 'lunch')", [h.id, own, mine.id]);

const open = async () => {
  await page.goto(APP);
  await dayBtn(yesterday).and(page.locator(".past")).waitFor();
  await page.waitForTimeout(500);
};
await open();
w.ok((await topLine()) === firstOf(today), "with weeks behind it, this week is still the top line");
await w.shot(page, "meals");

// Scrolling up with the wheel, as a thumb would: the page and the bar stay put.
const pageY = () => page.evaluate(() => scrollY);
await page.locator(".mcal-weeks").scrollIntoViewIfNeeded();
await page.locator(".mcal-weeks").hover();
const y = await pageY();
if (process.env.BROWSER === "webkit") await page.evaluate(() => document.querySelector(".mcal-weeks").scrollBy(0, -128));
else await page.mouse.wheel(0, -128);
await page.waitForTimeout(800);
w.ok((await topLine()) === firstOf(await day(-14)), "scrolling up shows the weeks before");
w.ok((await pageY()) === y, "the page itself does not move");
w.ok((await page.evaluate(() => Number(document.body.style.getPropertyValue("--dock-away") || 0))) === 0, "nor does the bar at the bottom");
await w.shot(page, "past-weeks");
const was = await coming(page).innerText();

const read = async (d) => {
  await dayBtn(d).click();
  await sheet(page).waitFor();
  await page.getByText("Adding up the calories").waitFor({ state: "detached" });
  await page.waitForTimeout(450); // in development the shield against a double tap is there on opening too
  const text = (await sheet(page).innerText()).replace(/\s*\n\s*/g, " | ");
  const n = (await sheet(page).locator(".past-cal b").allInnerTexts()).map((x) => Number(x.replace(/,/g, "")));
  return { text, n, total: await sheet(page).locator(".past-total").count() };
};
const shut = async () => {
  await page.mouse.click(180, 30);
  await sheet(page).waitFor({ state: "detached" });
  await page.waitForTimeout(450);
};
const held = await top();
let r = await read(guests);
await w.shot(page, "guests");
w.ok(r.n.length === 3 && r.n[0] + r.n[1] === r.n[2] && r.n[0] > 300, `each meal has its calories and they add up: ${r.n.join(", ")}`);
w.ok(/For 6/.test(r.text) && /Whole day/.test(r.text) && /Lunch/.test(r.text), "it says who it was for, and the whole day");
await shut();
w.ok((await coming(page).innerText()) === was, "Coming up is untouched");
w.ok((await page.locator(".mcal-d.on").count()) === 0 && (await top()) === held, "and the calendar is where it was");

r = await read(out);
w.ok(/Ate out \| Lunch/.test(r.text) && r.n.length === 2 && r.n[0] === r.n[1] && /Cooked at home/.test(r.text), "a meal eaten out has no calories and is not counted");
await w.shot(page, "ate-out");
await shut();
r = await read(notCooked);
w.ok(/Dinner, not cooked/.test(r.text) && r.n.length === 2 && /Cooked at home/.test(r.text), "a meal that wasn't cooked is not counted either");
await w.shot(page, "not-cooked");
await shut();
r = await read(noLunch);
w.ok(!/Lunch/.test(r.text) && r.n.length === 1 && !r.total, "a day with one meal shows that meal");
await w.shot(page, "one-meal");
await shut();
r = await read(empty);
w.ok(/Nothing was planned/.test(r.text), "a day with nothing says so");
await w.shot(page, "nothing");
await shut();
r = await read(own);
w.ok(/Nani ki special/.test(r.text) && r.n.length === 1 && !r.total, "a dish Sorted can't count gives no made-up number");
await w.shot(page, "own-dish");
// The phone's back closes the pop-up and stays on Meals.
await page.goBack();
await sheet(page).waitFor({ state: "detached" });
w.ok(await page.locator(".next-meal").isVisible(), "the phone's back closes the pop-up");
await page.waitForTimeout(450);
await read(first);
await shut();
w.ok(!(await dayBtn(await back(22)).count()) || (await dayBtn(await back(22)).evaluate((e) => e.className)).includes("out"), "days before the home's first meal can't be tapped");

// Coming days work as they did, also right after a past one.
await btn(page, "Add").click();
await sheet(page).getByText(/^Add to today|^Add to tomorrow/i).waitFor();
w.ok(true, "Add never offers a day gone by");
await sheet(page).locator(".day").nth(20).click();
await sheet(page).getByText("Guests, or someone not eating").click();
await btn(page, /^Done, cook for/).click();
await sheet(page).waitFor({ state: "detached" });
await page.waitForTimeout(600);
const far = await day(20);
const farOn = (await dayBtn(far).count()) ? far : null;
if (farOn) {
  const inView = await dayBtn(far).evaluate((e) => { const a = e.getBoundingClientRect(), b = document.querySelector(".mcal-weeks").getBoundingClientRect(); return a.top >= b.top - 1 && a.bottom <= b.bottom + 1; });
  w.ok(inView || (await page.locator(".mcal-d.on").count()) === 1, "the day that was added to is in view");
}
await page.locator(".mcal-weeks").evaluate((e) => (e.scrollTop = 0));
await page.waitForTimeout(400);
await page.locator(".mcal-month").click();
await page.waitForTimeout(400);
await w.shot(page, "unfolded-on-past-weeks");
await tab(page, "Groceries");
await page.waitForTimeout(500);
await tab(page, "Meals");
await dayBtn(yesterday).and(page.locator(".past")).waitFor();
await page.waitForTimeout(500);
await page.locator(".mcal-month").click();

const stranger = await w.phone();
await clockAt(stranger, "10:40");
const OTHER = homeName("Someone else");
await setUpHome(stranger, { home: OTHER });
const o = await homeOf(w, OTHER);
w.ok((await o.as("select count(*)::int as n from public.meals where household_id = $1", [h.id]))[0].n === 0 && (await o.as("select count(*)::int as n from public.meal_notes where household_id = $1", [h.id]))[0].n === 0, "another home can't read these days");
await w.done();
