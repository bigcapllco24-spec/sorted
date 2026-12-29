// Every pop-up closes the same easy way: its ✕, or pulling it down. A short pull, reading on, or typing
// doesn't close it, and the page behind stays as it was. Needs: pnpm dev:stack and the web app (see README.md).
import { APP, btn, homeName, homeOf, laterToAll, pull, setUpHome, sheet, walk } from "./lib.mjs";
const w = await walk("sheets", { phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "en-IN", timezoneId: "Asia/Kolkata", hasTouch: true } });
const page = await w.phone();
const HOME = homeName("Pop-ups");
const seen = [];
const gone = () => sheet(page).waitFor({ state: "detached", timeout: 3000 }).then(() => true, () => false);
const settle = () => page.waitForTimeout(450); // the shield against a double tap

/** Opens it twice: closed once with the ✕ and once by pulling. `stays`: leave it open for the script. */
async function both(name, open, stays = false) {
  const url = page.url();
  await open();
  await sheet(page).waitFor();
  await w.shot(page, name.toLowerCase().replace(/[^a-z]+/g, "-"));
  await w.look(page, `${name}, phone held sideways`, [{ width: 844, height: 390 }]);
  const x = page.locator(".sheet-x");
  const box = await x.boundingBox();
  w.ok((await x.count()) === 1 && box.width >= 44 && box.height >= 44, `${name}: one ✕, big enough for a thumb`);
  await x.click();
  w.ok((await gone()) && page.url() === url, `${name}: the ✕ closes it and the page stays`);
  await settle();
  await open();
  await sheet(page).waitFor();
  await settle();
  await pull(page, 40, { slow: 30 });
  await page.waitForTimeout(250);
  w.ok((await sheet(page).count()) === 1 && (await sheet(page).evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).f)) === 0, `${name}: a short pull lets it come back`);
  await pull(page, 200);
  w.ok((await gone()) && page.url() === url, `${name}: pulling it down closes it`);
  await settle();
  seen.push(name);
  if (stays) await open();
}

await setUpHome(page, {
  home: HOME,
  at: async (step) => {
    if (step === "is-this-the-number") await both("Setup: is this the number", async () => (await sheet(page).count()) || btn(page, "Next").click(), true);
  },
});

// The prompts a new home meets: each is closed with its ✕ and doesn't come back.
await sheet(page).waitFor();
const first = await sheet(page).locator("h3").innerText();
await page.locator(".sheet-x").click();
await page.waitForTimeout(900);
w.ok(!(await sheet(page).count()) || (await sheet(page).locator("h3").innerText()) !== first, `"${first}" closes with its ✕`);
await laterToAll(page);

const h = await homeOf(w, HOME);
const day = async (n) => (await h.day(n)).d;
for (const n of [0, 1, 2]) await h.plan(await day(n), "dinner", ["rajma", "plain_rice"]);
const go = async (path, ready) => {
  if (page.url() !== APP + path) await page.goto(APP + path);
  await page.locator(ready).first().waitFor();
  await page.waitForTimeout(500);
};
await page.goto(APP);
await go("/", ".next-meal");
await both("Meals: add", () => btn(page, "Add").click());
await both("Meals: a meal", () => page.locator("button.meal-line").first().click());
await both("Meals: who's eating", async () => {
  await btn(page, "Add").click();
  await sheet(page).getByText("Guests, or someone not eating").click();
  await sheet(page).getByText(/^Who's eating/).waitFor();
});
await both("Meals: away", async () => {
  await btn(page, "Add").click();
  await sheet(page).getByText("Away for a few days").click();
  await sheet(page).getByRole("group", { name: "First day away" }).waitFor();
});

// Rows that slide sideways, and a pop-up that has been scrolled, keep their own movement.
await btn(page, "Add").click();
await settle();
await pull(page, 30, { on: ".day.on", dx: -160 });
await page.waitForTimeout(300);
w.ok((await sheet(page).count()) === 1, "sliding the days sideways doesn't close it");
await page.setViewportSize({ width: 390, height: 300 });
const scrolls = await sheet(page).evaluate((e) => ((e.scrollTop = 60), e.scrollTop));
if (scrolls > 0) {
  await pull(page, 200, { on: ".day.on" });
  await page.waitForTimeout(400);
  w.ok((await sheet(page).count()) === 1, "nor does scrolling back up in a long one");
  w.ok((await page.locator(".sheet-x").boundingBox()).y >= (await sheet(page).boundingBox()).y - 1, "and its ✕ stays in sight");
}
await page.setViewportSize({ width: 390, height: 844 });
await page.locator(".sheet-x").click();
await gone();
await settle();

const pick = `/pick/${await day(3)}/dinner`;
await go(pick, ".dish-tile, .pick");
await both("Pick: which meal", () => page.locator("h1 button, .pick h1, .pick .title").first().click());
await both("Pick: who eats", () => page.getByRole("button", { name: /^For \d/ }).first().click());
await both("Pick: not cooking", () => btn(page, /Not cooking/).click());

await go(`/tomorrow/${await day(1)}`, ".approve");
await both("Approve: ingredients", () => btn(page, /See all|ingredients/).click());

await go("/house", ".house");
await both("House: a person", () => page.locator(".house button").filter({ hasText: "You" }).first().click());
await both("House: invite", () => btn(page, "Invite").click());
await both("House: all payments", () => btn(page, "All payments").click());
await both("House: add a payment", async () => {
  await btn(page, "All payments").click();
  await btn(sheet(page), "Add a payment").click();
  await sheet(page).getByLabel("Amount in rupees").waitFor();
});
await both("House: food this week", () => page.getByRole("button", { name: /Food this week/ }).click());
await both("House: the cook", () => page.getByRole("button", { name: /^R?\s*Rekha/ }).first().click());
await both("House: a day off", async () => {
  await page.getByRole("button", { name: /^R?\s*Rekha/ }).first().click();
  await sheet(page).getByText("Days off").click();
});

await go("/settings", ".row-link");
await both("You: sign out", () => btn(page, "Sign out on this phone").click());
await both("You: leave", () => btn(page, /^Leave /).click());
await both("You: feedback", () => btn(page, /Tell us what you think/).click());

console.log(`${seen.length} pop-ups`);
await w.done();
