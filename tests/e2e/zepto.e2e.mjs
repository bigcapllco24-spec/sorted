// Ordering from Zepto, against the stand-in Zepto of `pnpm dev:stack` (no real orders): from a typed list,
// connect and pick the address, the shop in Groceries (packs, aisles, search), the cart (change a brand,
// quantities, what Sorted added), Zepto's bill, paying, and an order left unpaid.
// Needs: a freshly started dev stack (the stand-in has one account and one cart) and the web app, see
// README.md. SCREEN="320x568" runs the same taps on another size. Pictures: build/e2e-shots/zepto/.
import { API, APP, PHONE, ask, btn, cookSays, homeName, homeOf, laterToAll, setUpHome, sheet, strip, tab, walk } from "./lib.mjs";

const [width, height] = (process.env.SCREEN ?? "390x844").split("x").map(Number);
const w = await walk("zepto", { phone: { ...PHONE, viewport: { width, height } } });
const { bug, db, ok, sees, shot } = w;
const page = await w.phone();
page.on("dialog", (d) => d.accept());
const see = (text, what) => sees(page.getByText(text), what);
const count = (name) => page.getByRole("group", { name: `How many ${name}`, exact: true });
/** The strip above Groceries: what is in the cart, and what it costs. */
const cartSays = async (words) => {
  await strip(page).getByText(words).first().waitFor();
  ok(true, `the strip says ${words}`);
};
/** Pay, one tap. Not in the first moment the bill is there: that tap is left over from the button before it. */
const payNow = async () => {
  await btn(page, /^Pay ₹/).waitFor();
  await page.waitForTimeout(700);
  await btn(page, /^Pay ₹/).click();
};

const HOME = homeName("Mehra");
const { number } = await setUpHome(page, { home: HOME });
await laterToAll(page);
const home = await homeOf(w, HOME);
// The 7 pm fill counts as done for today, so a run in the evening sees the same cart as one at noon.
await db.query("select public.zepto_srv_daily_take($1, 'fill')", [home.id]);

// Three things typed at once are the list, before any Zepto; the strip offers prices.
await page.goto(`${APP}/groceries`);
await btn(page, "Search, or type a list").click();
const box = page.getByLabel("Search, or type a whole list");
await box.fill("onion, paneer, tomato");
await btn(page, "Add all 3 to the list").click();
await sees(strip(page).getByText("3 items"), "a typed list is on the list, and the strip counts it");
await sees(page.locator(".g-tray").getByText("Your list"), "Groceries shows it as your list");
await shot(page, "list-before-zepto", true);
await btn(strip(page), "See prices").click();
await btn(sheet(page), "Connect Zepto").click();
await page.getByRole("dialog", { name: "How connecting Zepto works" }).getByRole("button", { name: "Close" }).click();
await shot(page, "connect", true);
await page.waitForTimeout(10_500); // a real sign-in takes longer than what is on the phone counts as fresh (10 seconds)
await btn(page, /^Connect Zepto$/).click(); // the stand-in signs in at once and returns to the app
await see("Where should Zepto deliver?", "signed in, and back in the app to pick the address");
await shot(page, "address");
await page.locator(".zp-card button.zp-row").filter({ hasText: "Home" }).click();
await page.waitForTimeout(800);

// Groceries is the shop: each thing on the list as the pack Zepto has, with its price.
await page.goto(`${APP}/groceries`);
const line = (name) => page.locator(".g-tray .g-row").filter({ has: page.getByText(name, { exact: true }) });
await sees(line("Paneer").getByText("₹99"), "paneer shows as the pack this home bought before");
await sees(btn(page, /^Add all 3, ₹/), "one tap would add the whole list, at the price it says");
await sees(page.getByRole("button", { name: /^Delivering to Home/ }), "and where it goes");
await shot(page, "your-list");
// Not wanted after all: the ✕ takes it off the list, and Undo puts it back.
await btn(page, "Take Onion off the list").click();
await sees(page.getByText("Onion taken off the list"), "the ✕ takes one thing off the list");
await sees(btn(page, /^Add all 2, ₹/), "and the rest stay");
ok((await line("Onion").count()) === 0, "it is gone from the page");
// The page shows it at once and saves it a moment later.
const onionLeft = async () => (await w.one("select count(*)::int as n from public.shopping_items where household_id = $1 and item_id = 'onion' and removed_at is null", [home.id])).n;
for (let i = 0; i < 40 && (await onionLeft()) > 0; i++) await page.waitForTimeout(100);
ok((await onionLeft()) === 0, "and from the home's list");
await btn(page, "Undo").click();
await sees(btn(page, /^Add all 3, ₹/), "Undo puts it back");
await shot(page, "groceries-list", true);
await line("Paneer").getByRole("button", { name: /Change$/ }).click();
await sees(sheet(page).getByRole("radio", { name: /Amul Fresh Paneer/ }), "a tap shows the other packs");
await sheet(page).getByRole("radio", { name: /Amul Fresh Paneer/ }).click();
await shot(page, "packs");
await btn(sheet(page), "Add to cart, ₹95").click();
await sees(line("Paneer").getByText("₹95"), "and the one picked goes in the cart");
await btn(page, "Take out Paneer").click();
await strip(page).getByText("1 item").waitFor({ state: "detached" });
await page.waitForTimeout(2500);

// An aisle: Add, plus, minus, and out again; adverts are left out.
await page.locator(".g-aisles").getByRole("button", { name: "Vegetables" }).click();
const aisle = page.getByRole("region", { name: "Vegetables" });
await sees(aisle.getByText("Potato"), "an aisle shows what Zepto has");
ok((await page.getByText("Onion Farm Select").count()) === 0, "without Zepto's adverts");
await btn(aisle, "Add Potato").click();
await cartSays("1 item, ₹32");
await btn(aisle, "One more Potato").click();
await cartSays("1 item, ₹64"); // one thing, two of it: the cart and the bill count the same way
await sees(page.locator(".g-under .g-tile").filter({ hasText: "Potato" }).locator(".g-step span", { hasText: /^2$/ }), "and Groceries knows it as the potato it asks about");
await shot(page, "aisle");
await btn(aisle, "One less Potato").click();
await cartSays("1 item, ₹32");
await btn(aisle, "Take out Potato").click();
await strip(page).getByText("1 item").waitFor({ state: "detached" });
ok(true, "minus at one takes it out");
await btn(aisle, /^Sort/).click();
await sheet(page).getByRole("radio", { name: "Lowest price" }).click();
await btn(sheet(page), "Show").click();
await sheet(page).waitFor({ state: "detached" });
const prices = (await aisle.locator(".g-tile:not(.out) .g-price").allInnerTexts()).map((t) => Number(t.replace(/\D/g, "")));
ok(prices.length > 2 && prices.every((p, i) => !i || prices[i - 1] <= p), `sorted by price: ${prices.join(", ")}`);
await shot(page, "aisle-sorted");

// Search: Zepto's own things while typing, everyday words, and a whole list with amounts.
await btn(aisle, "Search").click();
await see("You buy these", "search opens on what this home buys");
await sees(page.getByRole("region", { name: "Search" }).getByText("Milky Mist Paneer"), "from its Zepto orders");
const found = page.getByRole("region", { name: "Search" }).locator(".g-row");
await box.fill("ketchup");
await sees(found.getByText("Kissan Tomato Ketchup"), "typing finds Zepto's products, with nothing to press");
await box.fill("pyaaz");
await sees(found.getByText("Onion", { exact: true }), "pyaaz finds onion");
await shot(page, "search");
await box.fill("2 kg potato, ketchup");
await btn(page, /^Add all 2, ₹/).waitFor();
await sees(found.filter({ hasText: "Potato" }).getByText("1 kg, 2 packs"), "a typed list with amounts: 2 kg of potato is two packs");
bug((await found.filter({ hasText: "ketchup" }).locator(".g-price").innerText()) === "₹90", "ketchup in a typed list is ketchup (₹90), not the cheapest thing with one of its words (1 kg of tomatoes, ₹44)");
await shot(page, "search-a-list");
await btn(page, /^Add all 2, /).click();
await see("Added 2 things", "and goes in with one tap");
await btn(page, "Undo").click();
await strip(page).getByText(/items?, ₹/).waitFor({ state: "detached" });
ok(true, "Undo takes it out again");
await page.waitForTimeout(2500); // the change reaches Zepto's cart

// The cart. What was in the real Zepto cart before shows here, ahead of any bill.
await page.goto(`${APP}/zepto`);
await sees(page.getByRole("heading", { name: "Your cart" }), "the cart opens");
await sees(page.getByRole("region", { name: "Left in your Zepto cart" }).getByText("Chips").first(), "what is left in the real Zepto cart from before is named (no Chips? start a fresh dev stack)");
await shot(page, "cart-leftovers", true);
await btn(page, "Build cart from my list").click();
await sees(page.locator(".zp-item").nth(2), "the list goes in the cart in one tap");
ok((await btn(page, /more from your list$/).count()) === 0, "all of the list is in it");
await shot(page, "cart-filled", true);
// What Sorted adds by itself is called out as not the person's own, with a way to undo it.
await db.query("update public.zepto_cart_lines set added_by = 'Sorted' where household_id = $1", [home.id]);
await page.waitForTimeout(10_500); // what is on the phone counts as fresh for 10 seconds
await page.reload();
await see(/Sorted added these 3, not you/, "what Sorted added is said plainly");
await see("Undo: remove what Sorted added", "with an undo for all of it");
await shot(page, "cart-added-by-sorted", true);
await page.goto(`${APP}/groceries`);
await cartSays("Sorted added 3 of them");
await db.query("update public.zepto_cart_lines set added_by = 'Priya' where household_id = $1", [home.id]);
await page.waitForTimeout(10_500);

// Change a brand, and always buy it.
await page.goto(`${APP}/zepto`);
const tomato = page.locator(".zp-item").filter({ hasText: "Tomato" });
await tomato.getByRole("button", { name: /^Remove / }).click();
await sees(btn(page, "Add 1 more from your list"), "with something taken out, the cart offers it back from the list");
await btn(page, "Undo").click();
await sees(tomato, "Undo puts it back");
await page.waitForTimeout(2500);
await btn(page, /Paneer, 200 g\. Change/).click();
await sheet(page).getByRole("radio", { name: /Amul Fresh Paneer/ }).click();
await page.getByRole("switch", { name: "Always buy this one" }).click();
await shot(page, "brands", true);
await btn(page, "Use this, ₹95").click();
await see("Items on Zepto", "back in the cart");
await sees(page.locator(".zp-item").getByText("Amul Fresh Paneer"), "with the brand picked");
await page.waitForTimeout(3000);
ok((await db.query("select 1 from public.zepto_usuals where household_id = $1 and variant_id = 'v-paneer-amul'", [home.id])).rowCount > 0, "and it is the one bought from now on");
// The cart opens the same search as Groceries, which adds nothing until a plus is tapped.
await btn(page, "Add something else").click();
await box.fill("paneer");
await sees(found.first().getByText("Milky Mist Paneer"), "a search from the cart starts with what this home buys");
await shot(page, "cart-search");
await btn(page.getByRole("region", { name: "Your cart" }), "View cart").click();
await page.getByRole("region", { name: "Search" }).waitFor({ state: "detached" });
ok((await page.locator(".zp-item").count()) === 3, "looking has added nothing");
// One more; out, with Undo; and the list can put it back.
const onion = page.locator(".zp-item").filter({ hasText: "Onion" });
await onion.getByRole("button", { name: "One more" }).click();
await sees(onion.locator(".zp-qty b", { hasText: "2" }), "one tap for one more");
await onion.getByRole("button", { name: "One less" }).click();
await onion.getByRole("button", { name: /^Remove / }).click();
await see(/Removed Onion/, "one tap to remove");
await btn(page, "Add 1 more from your list").click();
await sees(onion, "and the list puts it back");
ok((await page.locator("nav").count()) === 0, "no tabs on the cart: one job on the screen");
await page.goto(`${APP}/groceries`);
await cartSays(/^3 items, ₹/);
await see("Your list is in the cart", "Groceries folds the list: it is in the cart");
await btn(page, /^Your list is in the cart/).click();
await shot(page, "groceries-in-the-cart", true);
// A dear cart still fits the strip on the smallest iPhone.
await db.query("update public.zepto_cart_lines set price_paise = price_paise + 176899 where household_id = $1 and variant_id = 'v-onion-1kg' and order_id is null", [home.id]);
await page.setViewportSize({ width: 320, height: 568 });
await page.waitForTimeout(10_500);
await page.reload();
await cartSays("3 items, ₹1,946.99");
ok((await strip(page).getByText("3 items, ₹1,946.99").evaluate((e) => e.getClientRects().length && e.getBoundingClientRect().height)) < 60, "on two lines at most: the amount and what it is");
await shot(page, "dear-cart-small-phone");
await db.query("update public.zepto_cart_lines set price_paise = price_paise - 176899 where household_id = $1 and variant_id = 'v-onion-1kg' and order_id is null", [home.id]);
await page.setViewportSize({ width, height });
await page.waitForTimeout(10_500);

// Zepto's bill: fees, and what isn't from this order, named, out with one tap. Only a held thumb pays.
await page.goto(`${APP}/zepto`);
await btn(page, /^See Zepto's bill/).click();
await see("Also in your Zepto cart, not from this order", "the bill names what isn't from this order");
await shot(page, "bill-with-extras", true);
await btn(page, "Remove Chips").click();
await page.getByText("Also in your Zepto cart").waitFor({ state: "detached" });
ok(true, "one tap takes it out");
await btn(page, /^Pay ₹/).waitFor();
await shot(page, "bill", true);
const orders = async () => (await db.query("select status, total_paise from public.zepto_orders where household_id = $1 order by created_at", [home.id])).rows;
await btn(page, "Back").click();
// A quick second tap where "See Zepto's bill" was: the bill is there, and nothing is ordered.
await page.evaluate(() => {
  const seen = new MutationObserver(() => {
    const pay = [...document.querySelectorAll("button")].find((b) => /^Pay ₹/.test(b.textContent));
    if (pay) (seen.disconnect(), pay.click(), (window.tappedPay = true));
  });
  seen.observe(document.body, { childList: true, subtree: true, characterData: true });
});
await btn(page, /^See Zepto's bill/).click();
await page.waitForFunction(() => window.tappedPay);
await page.waitForTimeout(1500);
ok((await orders()).length === 0 && (await btn(page, /^Pay ₹/).isVisible()), "a double tap on the button before it orders nothing");
// Zepto may have the order but its answer never came: said once, and not blamed on someone else at home.
const answers = { pay: { ok: false, code: "pay_unsure", error: "Zepto didn't say whether it took the order. Look in the Zepto app before you pay again." }, quote: { ok: false, code: "paying", error: "Someone at home is paying right now." } };
// Answered inside the page: Safari's engine doesn't show the test what a request to the server says.
await page.evaluate((answers) => {
  const real = window.fetch;
  window.realFetch = real;
  window.fetch = async (url, init) => {
    const said = String(url?.url ?? url).endsWith("/functions/v1/zepto") && typeof init?.body === "string" && answers[JSON.parse(init.body).action];
    return said ? new Response(JSON.stringify(said), { headers: { "content-type": "application/json" } }) : real(url, init);
  };
}, answers);
await payNow();
await see(/didn't say whether it took the order/, "no clear answer is said");
ok((await page.getByText(/didn't say whether it took the order/).count()) === 1, "once");
await shot(page, "not-confirmed", true);
await btn(page, "Back to cart").click();
await btn(page, /^See Zepto's bill/).click();
await see(/still hasn't said whether it took your order/, "asked again too soon: it is their own order that is unanswered");
ok((await page.getByText("Someone at home is paying").count()) === 0, "not someone else paying");
await page.evaluate(() => void (window.fetch = window.realFetch));
await btn(page, /^See Zepto's bill/).click();
await payNow();
await see("Waiting for your payment", "one tap on Pay places the order");
ok((await orders()).length === 1, "one order");
await shot(page, "pay", true);
await page.reload(); // a phone may throw the page away while the person is in the UPI app
await see("Waiting for your payment", "still about paying after the page is loaded again");
await fetch(`${API}/fake-zepto/paid`, { method: "POST" }); // the person pays in their UPI app
await see("Ticked off your list", "the screen turns to paid by itself");
await shot(page, "paid", true);
await btn(page, "Something missing or damaged?").click();
await btn(sheet(page), "Put back on list").click();
await see("It's back on your shopping list", "something missing goes back on the list");
await page.keyboard.press("Escape");
await sheet(page).waitFor({ state: "detached" });
await tab(page, "Groceries");
await sees(strip(page).getByText(/^Paid ₹/), "Groceries says it is paid and on the way");
await tab(page, "House");
await btn(page, "All payments").click();
await btn(sheet(page), /^Zepto orders/).click();
await sees(sheet(page).getByText("This month on Zepto, through Sorted"), "House keeps what was in each order");
await sees(sheet(page).getByText(/Amul Fresh Paneer/), "with the names");
await shot(page, "house-zepto-orders");
await page.keyboard.press("Escape");

// The cook adds something: Groceries says who asked, and one tap adds it and says yes.
cookSays(number, HOME);
cookSays(number, "Haan");
cookSays(number, "gobi khatam hai");
cookSays(number, "Haan"); // the bot reads it back first
await page.goto(APP);
await page.locator(".next-meal").waitFor();
await page.waitForTimeout(10_500);
await page.reload();
await ask(page, /^Rekha asked for/);
await page.goto(`${APP}/groceries`);
await sees(page.getByRole("heading", { name: "Rekha asked for 1" }), "what the cook asked for is under the cook's name");
const gobi = page.locator(".g-tray .g-row").filter({ hasText: "Cauliflower" });
await sees(gobi.getByText("₹45"), "with Zepto's price");
await shot(page, "cook-asked", true);
await gobi.getByRole("button", { name: "Add Cauliflower" }).first().click();
await cartSays("1 item, ₹45");
await page.waitForTimeout(2500);
await page.goto(`${APP}/zepto`);
await see("Rekha asked for this", "the cart says who asked for it");
await shot(page, "cart-added-by-cook", true);

// An order left unpaid must not take over "View cart": new things open the cart, with a note.
await btn(page, /^See Zepto's bill/).click();
await payNow();
await see("Waiting for your payment", "a second order waits for payment");
await btn(page, "Back").click();
await sees(page.locator(".zp-item").getByText("Cauliflower"), "back is the cart, with its things in it");
ok((await page.getByText(/waiting to be paid/).count()) === 0 && (await btn(page, /^See Zepto's bill/).isEnabled()), "nothing in between: the next tap is the bill again");
await shot(page, "cart-after-not-paying", true);
await btn(page, /^See Zepto's bill/).click();
await payNow();
await see("Waiting for your payment", "paying again");
await page.goBack(); // the phone's back
await sees(page.locator(".zp-item").getByText("Cauliflower"), "the phone's back is the cart too");
await btn(page, /^See Zepto's bill/).click();
await payNow();
await see("Waiting for your payment", "and again");
await btn(page, /^Not paying now/).click();
await sees(page.locator(".zp-item").getByText("Cauliflower"), "so is Not paying now");

// The app was closed while paying: Groceries shows the cart, and opening it puts the things back.
await btn(page, /^See Zepto's bill/).click();
await payNow();
await see("Waiting for your payment", "an order, and the app is closed");
await page.evaluate(() => sessionStorage.clear());
await page.goto(`${APP}/groceries`);
await sees(strip(page).getByText("Not paid yet"), "Groceries says it isn't paid");
await shot(page, "groceries-not-paid");
// Someone else at home placed it: looking at the cart takes nothing away from them.
const placed = (await db.query("select id, placed_by from public.zepto_orders where household_id = $1 and status = 'awaiting_payment'", [home.id])).rows[0];
await db.query("update public.zepto_orders set placed_by = null, placed_by_name = 'Rahul' where id = $1", [placed.id]);
await page.reload();
await strip(page).getByRole("link", { name: "View cart" }).click();
await see(/Ordered by Rahul/, "someone else's order is still theirs to pay");
await shot(page, "pay-someone-elses", true);
await btn(page, "Back").click();
await page.waitForURL(/groceries/);
await page.waitForTimeout(1000);
ok((await db.query("select status from public.zepto_orders where id = $1", [placed.id])).rows[0].status === "awaiting_payment", "and leaving it changes nothing");
await db.query("update public.zepto_orders set placed_by = $2, placed_by_name = 'Priya' where id = $1", [placed.id, placed.placed_by]);
await page.reload();
// No internet for the first try: said, with a way to try again.
// Refused inside the page, as above: Safari's engine doesn't show the test what a request says.
await page.evaluate(() => {
  const real = window.fetch;
  window.realFetch = real;
  window.fetch = async (url, init) => {
    if (typeof init?.body === "string" && init.body.includes('"action":"drop"')) throw new TypeError("Load failed");
    return real(url, init);
  };
});
await strip(page).getByRole("link", { name: "View cart" }).click();
await see(/aren't back in the cart yet/, "with no internet it says the things aren't back yet");
await shot(page, "not-back-yet", true);
await page.evaluate(() => void (window.fetch = window.realFetch));
await btn(page, "Try again").click();
await sees(page.locator(".zp-item").getByText("Cauliflower"), "and Try again puts them back");

// The money of an order that was put back comes after all: nothing is bought twice.
await btn(page, "Add more things").click();
await page.locator(".g-aisles").getByRole("button", { name: "Vegetables" }).click();
await btn(aisle, "Add Potato").click();
await cartSays("2 items, ₹77");
await page.waitForTimeout(2500);
await strip(page).getByRole("link", { name: "View cart" }).click();
await fetch(`${API}/fake-zepto/paid`, { method: "POST" });
const before = (await orders()).length;
await btn(page, /^See Zepto's bill/).click();
await see(/^Your earlier payment of ₹\d+ came through/, "a late payment is noticed before a new bill");
ok((await page.locator(".zp-item").getByText("Cauliflower").count()) === 0, "what was paid for is out of the cart");
await sees(page.locator(".zp-item").getByText("Potato"), "what was added since stays");
ok((await orders()).length === before, "and nothing new was ordered");
await shot(page, "late-payment", true);
await w.done();
