import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import { D, meal } from "../meals/fixtures.ts";
import { cookedLately, readLeftovers } from "./leftovers.ts";
import type { LeftoverFound, MealRow } from "../../../shared/src/index.ts";

const catalog = (f: string) => parse(readFileSync(new URL(`../../../../catalog/${f}.yaml`, import.meta.url), "utf8")) as { id: string; name: string; names: string[]; hi?: string }[];
const items = catalog("items").map((i) => ({ id: i.id, name: i.name, names: i.names }));
const dishes = catalog("dishes").map((d) => ({ id: d.id, name: d.name, names: d.hi ? [d.hi] : [] }));
const today = D(16);
const bhindi = meal(D(15), "lunch", ["aloo_gobi", "roti"]);
bhindi.dishes[0] = { ...bhindi.dishes[0]!, dish_id: "bhindi_masala", name: "Bhindi masala" };
const meals = [bhindi, meal(D(15), "dinner", ["rajma", "jeera_rice"]), meal(today, "lunch", ["aloo_gobi", "roti"])] as MealRow[];

const amount = (x: LeftoverFound) => x.amount.level ?? (x.amount.people ? `for ${x.amount.people}` : x.amount.count);
const names = (l: LeftoverFound[]) => l.map((x) => [x.name, amount(x)].filter(Boolean).join(" "));
const read = (text: string, o: { expected?: boolean; inFridge?: string[] } = {}) =>
  readLeftovers(text, { items, dishes, lately: cookedLately(meals, today, () => true), today, homeWords: ["sharma", "ghar"], inFridge: o.inFridge }, o.expected);
const left = (text: string, o = {}) => names(read(text, o)?.left ?? []);

describe("what is left over", () => {
  // As speech to text wrote real spoken notes, with and without commas, in both scripts.
  it.each([
    ["didi fridge mein rajma bacha hua hai aadha dabba", ["Rajma half"]],
    ["दीदी, fridge में राजमा बचा हुआ है आधा डिब्बा।", ["Rajma half"]],
    ["kal ka rajma bachaa hai aur thoda sa jeera rice bhi bachaa hai.", ["Rajma", "Jeera rice little"]],
    ["fridge mein bahut sara khana pada hai rajma aadha hai aloo gobhi thodi hai daal bachi hai char roti hai aur thoda raita bhi hai", ["Rajma half", "Aloo gobi little", "Dal", "Roti 4", "Raita little"]],
    ["राजमा दो लोगों का बचा है और जीरा राइस एक आदमी का।", ["Rajma for 2", "Jeera rice for 1"]],
    ["Sabji jyada ban gayi thi. Aloo gobhi aadhi se jyada bachi hai.", ["Aloo gobi lots"]],
    ["तीन रोटी और आधी दाल बची है", ["Roti 3", "Dal half"]],
    ["fridge mein moong dal ka halwa bacha hai aur hari chutney bhi rakhi hai", ["Moong dal ka halwa", "Hari chutney"]],
    ["rajma, thukpa aur kheer bachi hai", ["Rajma", "Thukpa", "Kheer"]],
    ["dal thodi chawal bahut roti do bachi hain", ["Dal little", "Jeera rice lots", "Roti 2"]],
    ["there is half dal left and 4 rotis", ["Dal half", "Roti 4"]],
  ])("%s", (text, want) => expect(left(text)).toEqual(want));

  it("ten dishes in one note", () => {
    expect(left("fridge mein rajma hai aadha, dal thodi, chawal do logon ka, aloo gobi, kadhi, paanch roti, raita, hari chutney, kheer aur gajar ka halwa")).toEqual([
      "Rajma half", "Dal little", "Jeera rice for 2", "Aloo gobi", "Kadhi", "Roti 5", "Raita", "Hari chutney", "Kheer", "Gajar ka halwa",
    ]);
  });

  it("knows which meal it is from", () => {
    expect(read("kal ka rajma bacha hai")!.left[0]).toMatchObject({ dish_id: "rajma", cooked_on: D(15), meal: "dinner" });
  });

  it("the rest of the note is kept for the usual rules", () => {
    expect(read("rajma bacha hua hai fridge mein aur paneer nahi hai tamatar bhi khatam hai")!.rest).toBe("paneer nahi hai, tamatar bhi khatam hai");
    expect(read("daal aur chawal bache hain aur kal main nahi aaungi")!.rest).toBe("kal main nahi aaungi");
  });

  it("raw things running low are not leftovers", () => {
    for (const t of ["tamatar bas do hi bache hai", "doodh thoda bacha hai", "ek pyaz bacha hai", "paneer thoda bacha hai", "dal thodi bachi hai", "fridge mein paneer rakha hai", "fridge mein doodh nahi hai", "fridge kharab hai", "paneer khatam ho gaya hai fridge mein", "bachche ne khana nahi khaya", "kal ki chhutti chahiye", "kal ka kya banau"]) expect(read(t), t).toBeNull();
  });

  it("which sabzi, when two were cooked", () => {
    expect(names(read("thodi sabzi bachi hai")!.which!.options)).toEqual(["Aloo gobi", "Bhindi masala"]);
    expect(left("aaj ki sabzi bachi hai")).toEqual(["Aloo gobi"]);
    expect(left("kal wali sabzi bachi hai")).toEqual(["Bhindi masala"]);
  });

  it("nothing named, and nothing left", () => {
    expect(read("didi kal raat ka khana bacha hua hai")!.vague).toBe(true);
    expect(read("kuch nahi bacha di di sab khatam ho gaya")!.nothing).toBe(true);
  });

  it("finished, spoiled and thrown away", () => {
    const o = { inFridge: ["Rajma"] };
    expect(names(read("rajma kharab ho gaya tha maine phenk diya", o)!.gone)).toEqual(["Rajma"]);
    expect(names(read("rajma humne kha liya", o)!.gone)).toEqual(["Rajma"]);
    const eaten = read("kal wala rajma khatam ho gaya aur dal thodi bachi hai", o)!;
    expect([names(eaten.gone), names(eaten.left)]).toEqual([["Rajma"], ["Dal little"]]);
  });

  it("asked what is left, names alone are the answer", () => {
    const o = { expected: true, inFridge: ["Dal"] };
    expect(left("rajma aur thode chawal", o)).toEqual(["Rajma", "Jeera rice little"]);
    expect(left("nahi sirf rajma", o)).toEqual(["Rajma"]);
    expect(names(read("dal nahi hai", o)!.gone)).toEqual(["Dal"]);
    expect(read("paneer nahi hai", o)).toBeNull();
    expect(read("kuch nahi", o)!.nothing).toBe(true);
  });
});
