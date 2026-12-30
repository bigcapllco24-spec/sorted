// The cook says in a voice note what is left over. Sorted reads it back, and only a yes puts it in that
// home's fridge, where the family sees it. Everything else in the note is still taken.
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import pg from "pg";
import { anon, as, freshDatabase, newPhone, refused, rpcAdapter } from "./helpers.ts";
import { processQueue, saveWebhook, type BotDeps } from "../../supabase/functions/_shared/bot.ts";
import { addDays, atIst, ist } from "../../packages/engines/src/days/days.ts";
import type { HomeFacts } from "../../packages/shared/src/index.ts";

let db: pg.Client;
const priya = newPhone();
const zoya = newPhone();
const COOK = "+919800000091";
const today = ist(new Date()).date;
const yesterday = addDays(today, -1);
let home: string;
let n = 0;
const outbox: string[] = [];
const spoken = new Map<string, string>();
let deps: BotDeps;

const incoming = async (message: Record<string, unknown>) => {
  const before = outbox.length;
  await saveWebhook(deps, { entry: [{ changes: [{ value: { contacts: [], messages: [{ from: COOK.slice(1), id: `wamid.left.${++n}`, timestamp: "1", ...message }] } }] }] });
  await processQueue(deps);
  return outbox.slice(before).join("\n");
};
const says = (words: string) => {
  spoken.set(`audio${n}`, words);
  return incoming({ type: "audio", audio: { id: `audio${n}`, mime_type: "audio/ogg" } });
};
const taps = (title: string) => incoming({ type: "interactive", interactive: { type: "button_reply", button_reply: { id: "b", title } } });
const facts = async (who = priya, id = home) => (await as(db, who, "select public.home_facts($1) as f", [id]))[0].f as HomeFacts;
const fridge = async () => (await facts()).fridge!.map((x) => [x.name, x.amount.level ?? x.amount.people ?? x.amount.count].filter(Boolean).join(" "));
const list = async () => (await facts()).list.map((x) => x.name);

beforeAll(async () => {
  db = await freshDatabase("sorted_leftovers");
  deps = {
    rpc: rpcAdapter(db),
    items: async () => (await db.query("select id, name, names from public.items")).rows,
    dishes: async () => (await db.query("select id, name, array_remove(array[name_hi], null) as names from public.dishes")).rows,
    now: () => atIst(today, "17:40"),
    downloadAudio: async (id: string) => ({ bytes: new TextEncoder().encode(id), mime: "audio/ogg" }),
    transcribe: async (audio: Uint8Array) => spoken.get(new TextDecoder().decode(audio))!,
    send: async (_phone: string, body: string) => {
      outbox.push(body);
      return { ok: true, wa_id: `wamid.left.out.${outbox.length}` };
    },
  } as unknown as BotDeps;
  home = (await as(db, priya, "select public.create_household('Sharma ghar', 'Priya') as r"))[0].r.household_id;
  await as(db, priya, "select public.set_cook($1, 'Rekha', $2, '10:30', '{}', '{lunch,dinner}')", [home, COOK]);
  await db.query("update public.links set consent_at = now() where household_id = $1", [home]);
  await as(db, priya, "select public.plan_meal($1, $2, 'lunch', $3)", [home, today, JSON.stringify([{ dish_id: "aloo_gobi" }, { dish_id: "roti" }])]);
  const { id } = (await db.query("insert into public.meals (household_id, date, meal, picked_at, cooked_at) values ($1, $2, 'dinner', now(), now()) returning id", [home, yesterday])).rows[0];
  await db.query("insert into public.meal_dishes (meal_id, position, dish_id, name) select $1, row_number() over (order by name) - 1, id, name from public.dishes where id in ('rajma', 'jeera_rice')", [id]);
}, 60_000);

beforeEach(async () => {
  await db.query("delete from public.fridge_leftovers");
  await db.query("delete from public.shopping_items");
  await db.query("update public.cooks set open_question = null");
});

afterAll(async () => {
  await db?.end();
});

it("one dish: read back, and in the fridge only after the yes", async () => {
  expect(await says("didi fridge mein rajma bacha hua hai aadha dabba")).toBe("*Sharma ghar*: Rajma (aadha) bacha hai. Sahi hai ji?");
  expect(await fridge()).toEqual([]);
  expect(await taps("Haan ji")).toBe("*Sharma ghar*: fridge mein likh liya. Shukriya ji!");
  expect((await facts()).fridge).toMatchObject([{ name: "Rajma", dish_id: "rajma", cooked_on: yesterday, meal: "dinner", amount: { level: "half", people: null, count: null }, added_by: "Rekha" }]);
});

it("ten dishes in one voice note", async () => {
  const back = await says("fridge mein rajma hai aadha, dal thodi, chawal do logon ka, aloo gobi, kadhi, paanch roti, raita, hari chutney, kheer aur gajar ka halwa");
  expect(back).toContain("• Rajma (aadha)\n• Dal (thoda)\n• Jeera rice (2 log ka)\n• Aloo gobi\n");
  await taps("Haan ji");
  expect((await fridge()).sort()).toEqual(["Aloo gobi", "Dal little", "Gajar ka halwa", "Hari chutney", "Jeera rice 2", "Kadhi", "Kheer", "Raita", "Rajma half", "Roti 5"]);
});

it("no: nothing is saved, and the cook says it again", async () => {
  await says("rajma aur roti bachi hui hai");
  expect(await taps("Nahi")).toMatch(/phir se bol dijiye, kya bacha hai/i);
  expect(await says("sirf rajma bacha hai")).toBe("*Sharma ghar*: Rajma bacha hai. Sahi hai ji?");
  await taps("Haan ji");
  expect(await fridge()).toEqual(["Rajma"]);
});

it("more said, or one taken back, before the yes", async () => {
  await says("rajma bacha hua hai");
  expect(await says("haan aur roti bhi hai char")).toContain("• Rajma\n• Roti (4)");
  expect(await says("rajma nahi hai")).toBe("*Sharma ghar*: Roti (4) bacha hai. Sahi hai ji?");
  await taps("Haan ji");
  expect(await fridge()).toEqual(["Roti 4"]);
});

it("missing things in the same note still go to the family, after their own yes", async () => {
  await says("Rajma bacha hua hai fridge mein aur paneer nahi hai");
  const next = await taps("Haan ji");
  expect(next).toContain("fridge mein likh liya");
  expect(next).toContain("paneer nahi. Sahi hai ji?");
  expect(await list()).toEqual([]);
  await taps("Haan ji");
  expect([await fridge(), await list()]).toEqual([["Rajma"], ["Paneer"]]);
});

it("something missing, said while the leftovers wait for a yes: both are kept", async () => {
  await says("rajma bacha hua hai");
  expect(await says("paneer nahi hai")).toContain("paneer nahi. Sahi hai ji?");
  expect(await taps("Haan ji")).toContain("Rajma bacha hai. Sahi hai ji?");
  await taps("Haan ji");
  expect([await fridge(), await list()]).toEqual([["Rajma"], ["Paneer"]]);
});

it("a day off in the same note", async () => {
  await says("daal aur chawal bache hain aur kal main nahi aaungi");
  expect(await taps("Haan ji")).toContain("Kal chhutti?");
});

it("no dish named: asked which", async () => {
  expect(await says("kal raat ka khana bacha hai")).toBe("*Sharma ghar*: kya kya bacha hai ji? Bol dijiye.");
  expect(await says("rajma aur thode chawal")).toContain("• Rajma\n• Jeera rice (thoda)");
});

it("eaten or thrown away: out of the fridge after a yes", async () => {
  await says("rajma aur roti bachi hui hai");
  await taps("Haan ji");
  expect(await says("rajma kharab ho gaya tha maine phenk diya")).toBe("*Sharma ghar*: Rajma khatam. Sahi hai ji?");
  await taps("Haan ji");
  expect([await fridge(), await list()]).toEqual([["Roti"], []]);
});

it("raw things running low go on the list, never in the fridge", async () => {
  await says("Tamatar bas do hi bache hain");
  await taps("Haan ji");
  expect([await fridge(), await list()]).toEqual([[], ["Tomato"]]);
});

it("said again: the same dish once, with the new amount", async () => {
  await says("rajma bacha hua hai");
  await taps("Haan ji");
  await says("rajma ab thoda hi bacha hai");
  await taps("Haan ji");
  expect(await fridge()).toEqual(["Rajma little"]);
});

it("leaves the fridge by itself a day after it was cooked", async () => {
  await says("rajma bacha hua hai");
  await taps("Haan ji");
  await db.query("update public.fridge_leftovers set good_until = now() - interval '1 minute'");
  expect(await fridge()).toEqual([]);
});

it("another home, and the app, cannot read or change a home's fridge", async () => {
  await says("rajma bacha hua hai");
  await taps("Haan ji");
  const other = (await as(db, zoya, "select public.create_household('Khanna ghar', 'Zoya') as r"))[0].r.household_id;
  expect(await as(db, priya, "select name from public.fridge_leftovers")).toEqual([{ name: "Rajma" }]);
  expect(await as(db, zoya, "select name from public.fridge_leftovers")).toEqual([]);
  expect((await facts(zoya, other)).fridge).toEqual([]);
  await refused(db, zoya, "select public.bot_save_leftovers($1, '[]', '{}')", [home]);
  await refused(db, priya, "delete from public.fridge_leftovers");
  await refused(db, anon, "select * from public.fridge_leftovers");
});
