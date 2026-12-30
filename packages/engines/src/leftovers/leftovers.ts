// What a cook says about food left in the fridge: "fridge mein rajma aadha hai, chaar roti bhi bachi
// hain, aur paneer nahi hai". Read before the stock rules, because "bacha hai" there means running
// low, and the family would be asked to buy more of what is left over.
//
// The note is cut into pieces. Each piece is about leftovers, about something else (`rest`, for the
// usual rules), or only names, which go with the piece beside them. Nothing here is saved: the
// conversation reads it back, and only a yes puts it in the fridge.
//
// "Tamatar do bache hain" stays with the stock rules: a raw thing is a leftover only when it is a
// dish this home cooked since yesterday, or the cook says it is cooked or old food.

import type { DishInMeal, FridgeAmount, IsoDate, LeftoverFound, Meal, MealRow } from "../../../shared/src/index.ts";
import type { NamedItem } from "../catalog/names.ts";
import { soundsSame, wordsWithRoles, type Word as Said } from "../voice/understand.ts";

/** `c`: the word with every long vowel written short, so "थोड़ी", "thodee" and "thodi" are one. */
type Word = Said & { c: string };
const short = (w: string) => w.replace(/aa+/g, "a").replace(/ee+/g, "i").replace(/oo+/g, "u");

/** A dish the home made since yesterday, newest first. */
export interface CookedLately { dish: DishInMeal; date: IsoDate; meal: Meal }

export interface LeftNote {
  left: LeftoverFound[];
  /** Eaten, spoiled or thrown away: taken out of the fridge. */
  gone: LeftoverFound[];
  /** "Sabzi" when two were cooked: which one? */
  which: { words: string; options: LeftoverFound[]; amount: FridgeAmount } | null;
  /** "Khana bacha hai": something is left, and nothing was named. */
  vague: boolean;
  /** "Kuch nahi bacha". */
  nothing: boolean;
  /** What was said about anything else, for the usual rules. */
  rest: string;
  /** Could also mean the raw thing is running low ("dal thodi bachi hai"). */
  maybe_stock: boolean;
}

/** Everyday names for cooked food: the word → the kind it is, and how it is written. */
type Kind = "dal" | "sabzi" | "rice" | "bread" | "dish";
const FOODS: { words: string; kind: Kind; name: string }[] = [
  { words: "dal daal", kind: "dal", name: "Dal" },
  { words: "sabzi sabji subzi subji sabziyan bhaji shaak tarkari", kind: "sabzi", name: "Sabzi" },
  { words: "chawal rice bhaat bhat", kind: "rice", name: "Rice" },
  { words: "roti rotiyan rotiya chapati chapathi chapatti phulka fulka", kind: "bread", name: "Roti" },
  ...(
    "paratha:paratha,parathe,parantha;puri:puri,poori,puriyan;naan:naan;raita:raita;kadhi:kadhi,kadi,karhi;biryani:biryani,biriyani;pulao:pulao,pulav;khichdi:khichdi,khichri;kheer:kheer;halwa:halwa,halva;chutney:chutney,chatni;rajma:rajma;chole:chole,chhole;sambar:sambar;rasam:rasam;idli:idli;dosa:dosa;upma:upma;poha:poha;curry:curry;gravy:gravy;soup:soup;salad:salad,salaad;khana:khana;pasta:pasta;noodles:noodles,maggi;chilla:chilla,cheela;kofta:kofta,kofte;kebab:kebab,kabab;cutlet:cutlet,tikki;sevai:sevai,seviyan;dalia:dalia;saag:saag;bharta:bharta;chicken:chicken;mutton:mutton;keema:keema;omelette:omelette;bhature:bhature,bhatura;manchurian:manchurian;pakora:pakora,pakode,pakoda;samosa:samosa,samose;gulab jamun:jamun;cake:cake;pizza:pizza;sandwich:sandwich"
      .split(";")
      .map((x) => x.split(":"))
      .map(([name, words]) => ({ words: words!.replace(/,/g, " "), kind: "dish" as Kind, name: name![0]!.toUpperCase() + name!.slice(1) }))
  ),
];
const foodOf = (w: Word) => FOODS.find((x) => x.words.split(" ").some((n) => short(n) === w.c || (n.length >= 4 && short(n).slice(0, 2) === w.c.slice(0, 2) && soundsSame(n, w.raw))));
const COUNTED = /^(roti|paratha|puri|naan|idli|dosa|chilla|kofta|kebab|cutlet|pakora|samosa|sandwich|vada)/i;

const LEFT = /^(bach[aeiou]+h?|bachgay[aei]+|bach|bakaya|leftovers?|left|remaining|ba+s[ie]+)$/;
const FRIDGE = /^(fridge|phrij|frij|phrid?j|frizz?|frize?|frizer|phrijar|refrigerator)$/;
const STAYS = /^(rakh[aei]+|rakhaa|pad[aei]+|padaa|par[ei]+|paraa?)$/;
const THROWN = /^(phe?nk[a-z]*|phenk[a-z]*|fe?nk[a-z]*|fe+k[a-z]*|pha?ink[a-z]*|threw|thrown)$/;
const SPOILT = /^(khara+b|sad|sad[aei]+|spoil[a-z]*|kharaab)$/;
const FINISHED = /^(khatam|khatm|khtm|khattam|finish|finished|over|eaten)$/;
const ATE = /^(kha|khay[aei]+|khaa|kha+y[aei]+|ate)$/;
const DAY = /^(kal|ra+t|subah|dopahar|shaam|sham|parso|parson|a+j|yesterday|yesterday's|night|night's|morning|lunch|dinner|nashta|naashta|last)$/;
const OF = /^(k[aei]+|wal[aei]+|val[aei]+|waal[aei]+|vaal[aei]+)$/;
const LITTLE = /^(thod[aei]+|thor[aei]+|kam|zara|jara|halk[aei]+|chhot[aei]+|little|some|bit)$/;
const HALF = /^(a+dh[aei]+|half)$/;
const LOTS = /^(bahut|bohot|bahot|ka+fi+|zya+da+|jya+da+|pu+r[aei]+|po+r[aei]+|full|bhar[aei]+|dher|sa+r[aei]+|lot|lots|plenty|much|itn[aei]+)$/;
const PEOPLE = /^(log|logo|logon|logo[mn]|a+da?mi[a-z]*|jan[ei]?|jano|people|person|persons|insa+n)$/;
const BOWL = /^(katori|kator[iey]+|plate|bowl|dabba|dabb[aei]+|dibba|dibb[aei]+|chammach|glass|patil[aei]+|bhagon[aei]+|container)$/;
const JOIN = /^(aur|or|and|tatha|ani|aru|lekin|magar|but|phir|bas|plus)$/;
const TRAIL = /^(na|naa|ji|didi|bhaiya|madam|sir|abhi|bhi|to|toh|aunty|please|both)$/;
/** Not part of a dish's name, however close to it. */
const NOT_NAME = /^(aur|men|mein|me|main|mai|ko|se|ne|par|pe|bhi|to|toh|ji|didi|bhaiya|madam|sir|hai|hain|he|h|hua|hui|hue|wo|woh|vo|jo|ye|yeh|do|tin|teen|ek|char|cha+r|pa+nch|sab|kuchh?|the|is|are|in|of|there|and|a|also|still|thi|tha|the|gay[aei]+|gaya+|abhi|na|sa|si|dekho|dekh|haan|han|arre|are|namaste|ghar)$/;

interface Name { from: number; to: number; words: Word[]; found: LeftoverFound | null; options?: LeftoverFound[]; raw: boolean; vague: boolean; lately: boolean }
interface Piece { words: Word[]; names: Name[]; is: "left" | "gone" | "rest" | "names" | "have" | "nothing" | "was" | "skip"; strong: boolean; weak: boolean }

const none = (): FridgeAmount => ({ level: null, people: null, count: null });
const found = (c: CookedLately): LeftoverFound => ({ name: c.dish.name, dish_id: c.dish.dish_id, home_dish_id: c.dish.home_dish_id, cooked_on: c.date, meal: c.meal, amount: none() });
const plainWords = (name: string) => name.replace(/\s*\([^)]*\)/g, "").toLowerCase().split(/[\s-]+/).filter((w) => w && !/^(with|or|and|nu|aur)$/.test(w));
const same = (a: string, w: Word) => short(a) === w.c || soundsSame(a, w.raw);

function kindOf(d: { name: string }): Kind {
  const n = d.name.toLowerCase();
  if (/\b(roti|paratha|puri|naan|bhakri|thepla|bhature|chapati|phulka)\b/.test(n)) return "bread";
  if (/\b(rice|pulao|biryani|bhaat|khichdi|chawal)\b/.test(n)) return "rice";
  if (/\b(dal|sambar|rasam|kadhi|amti|varan|rajma|chole)\b/.test(n)) return "dal";
  if (/\b(raita|salad|chutney|kheer|halwa|chai|coffee|idli|dosa|poha|upma|sandwich|omelette|chilla|chivda|toast)\b/.test(n)) return "dish";
  return "sabzi";
}

/** Every dish named in the words, longest name first. */
function namesIn(words: Word[], lately: CookedLately[], dishes: { id: string; name: string; names: string[] }[]): Name[] {
  const out: Name[] = [];
  const taken = (i: number, n: number) => out.some((x) => i < x.to && i + n > x.from);
  const at = (key: string[], i: number) => key.length > 0 && i + key.length <= words.length && key.every((k, j) => same(k, words[i + j]!)) && !taken(i, key.length);
  const put = (i: number, n: number, x: Omit<Name, "from" | "to" | "words">) => out.push({ from: i, to: i + n, words: words.slice(i, i + n), ...x });
  // 1. A dish made lately, by its whole name.
  const mine = lately.map((c) => ({ c, key: plainWords(c.dish.name) })).sort((a, b) => b.key.length - a.key.length);
  for (const { c, key } of mine) for (let i = 0; i < words.length; i++) if (at(key, i)) put(i, key.length, { found: found(c), raw: key.length === 1 && !!words[i]!.item, vague: false, lately: true });
  // 2. Any dish Sorted knows, when its name has two words or more.
  const known = dishes.flatMap((d) => [d.name, ...d.names].map((n) => ({ d, key: plainWords(n) }))).filter((x) => x.key.length > 1).sort((a, b) => b.key.length - a.key.length);
  for (const { d, key } of known) for (let i = 0; i < words.length; i++) if (at(key, i)) {
    const c = lately.find((x) => x.dish.dish_id === d.id);
    put(i, key.length, { found: c ? found(c) : { name: d.name.replace(/\s*\([^)]*\)/g, ""), dish_id: d.id, home_dish_id: null, cooked_on: null, meal: null, amount: none() }, raw: false, vague: false, lately: !!c });
  }
  // 3. An everyday word: "dal", "sabzi", "biryani", with what stands before it ("moong dal ka halwa", "hari chutney").
  for (let i = words.length - 1; i >= 0; i--) {
    if (taken(i, 1)) continue;
    const food = foodOf(words[i]!);
    if (!food) continue;
    if (food.name === "Khana") { put(i, 1, { found: null, raw: false, vague: true, lately: false }); continue; }
    let from = i;
    const mayJoin = (w: Word | undefined) => !!w && !w.stop && !DAY.test(w.c) && !NOT_NAME.test(w.c) && !OF.test(w.c) && !LEFT.test(w.c) && !FRIDGE.test(w.c) && !STAYS.test(w.c) && !LITTLE.test(w.c) && !HALF.test(w.c) && !LOTS.test(w.c) && !PEOPLE.test(w.c) && !BOWL.test(w.c) && (w.tag === "ITEM" || w.tag === "DESC" || w.tag === "GROUP" || (w.tag === "X" && !!w.raw));
    // Two foods side by side are two foods: "rajma chawal", "dal roti".
    const food2 = (w: Word) => { const x = foodOf(w); return x && x.kind !== "dish"; };
    if (from > 1 && OF.test(words[from - 1]!.c) && !words[from - 1]!.stop && mayJoin(words[from - 2]) && !taken(from - 2, 2)) {
      from -= 2;
      while (from > 0 && mayJoin(words[from - 1]) && !taken(from - 1, 1)) from--;
    } else while (from > 0 && mayJoin(words[from - 1]) && !taken(from - 1, 1) && !food2(words[from - 1]!) && !(foodOf(words[from - 1]!) && food.kind !== "dish")) from--;
    const own = words.slice(from, i + 1).filter((w) => !OF.test(w.c));
    // Made lately: a dish with those words in it, or the only one of its kind.
    const fits = lately.filter((c) => {
      const key = plainWords(c.dish.name);
      if (food.kind === "dish" || own.length > 1) return own.every((w) => key.some((k) => same(k, w) || !!foodOf(w)?.words.split(" ").includes(k)) || !!(foodOf(w) && foodOf(w)!.kind !== "dish" && foodOf(w)!.kind === kindOf(c.dish)));
      if (food.kind === "dal") return key.some((k) => /^(dal|daal|varan|amti)$/.test(k)) || (kindOf(c.dish) === "dal" && !key.some((k) => /^(rajma|chole|kadhi|sambar|rasam)$/.test(k)));
      if (food.kind === "rice") return key.some((k) => /^(rice|chawal|bhaat)$/.test(k));
      if (food.kind === "bread") return key.some((k) => /^(roti|chapati|phulka)$/.test(k));
      return kindOf(c.dish) === "sabzi";
    });
    const uniq = fits.filter((c, n) => fits.findIndex((x) => x.dish.name === c.dish.name) === n);
    const words_ = own.map((w) => { const x = foodOf(w); return x ? x.name.toLowerCase() : nice(w); }).join(" ");
    const joined = from < i && words.slice(from, i).some((w) => OF.test(w.c)) ? words.slice(from, i + 1).map((w) => { const x = foodOf(w); return x ? x.name.toLowerCase() : OF.test(w.c) ? w.roman.replace(/^kaa$/, "ka").replace(/^kee$/, "ki").replace(/aa$/, "a").replace(/ee$/, "i") : nice(w); }).join(" ") : words_;
    const free: LeftoverFound = { name: joined[0]!.toUpperCase() + joined.slice(1), dish_id: null, home_dish_id: null, cooked_on: null, meal: null, amount: none() };
    if (uniq.length === 1 || (uniq.length > 1 && food.kind !== "sabzi")) put(from, i + 1 - from, { found: found(uniq[0]!), raw: food.kind === "dal" || food.kind === "rice" || !!words[i]!.item, vague: false, lately: true });
    else if (uniq.length > 1) put(from, i + 1 - from, { found: null, options: uniq.map(found), raw: false, vague: false, lately: true });
    else put(from, i + 1 - from, { found: free, raw: from === i && (food.kind === "dal" || food.kind === "rice" || !!words[i]!.item), vague: false, lately: false });
  }
  // 4. Part of a name: "gobi" for the aloo gobi, "paneer" for the matar paneer.
  for (let i = 0; i < words.length; i++) {
    if (taken(i, 1) || NOT_NAME.test(words[i]!.c) || words[i]!.c.length < 3) continue;
    const fits = lately.filter((c) => plainWords(c.dish.name).some((k) => k.length > 3 && same(k, words[i]!)) || c.dish.ingredients.some((g) => g.item_id && g.item_id === words[i]!.item && plainWords(c.dish.name).some((k) => g.names.some((n) => n.toLowerCase() === k))));
    if (fits.length) put(i, 1, { found: found(fits[0]!), raw: true, vague: false, lately: true });
  }
  // 5. "Kal wali bhindi": an old vegetable is a cooked one.
  for (let i = 2; i < words.length; i++) {
    if (taken(i, 1) || !words[i]!.item || !OF.test(words[i - 1]!.c) || !DAY.test(words[i - 2]!.c)) continue;
    const name = nice(words[i]!);
    put(i, 1, { found: { name: name[0]!.toUpperCase() + name.slice(1), dish_id: null, home_dish_id: null, cooked_on: null, meal: null, amount: none() }, raw: false, vague: false, lately: false });
  }
  return out.sort((a, b) => a.from - b.from);
}

/** A word written the way people type it: "halavaa" is halwa. */
function nice(w: Word): string {
  return w.roman.replace(/ee$/, "i").replace(/aa$/, "a");
}

/** How much, from the words around a name. */
function amountIn(words: Word[], name: string): FridgeAmount {
  const a = none();
  words.forEach((w, i) => {
    const next = words[i + 1];
    if (w.tag === "NUM" && w.n !== undefined) {
      if (next && PEOPLE.test(next.c)) a.people = w.n;
      else if (next && BOWL.test(next.c)) a.level ??= w.n === 1 && !/^(dabb|dibb|pati|bhag|cont)/.test(next.c) ? "little" : null;
      else if (COUNTED.test(name)) a.count = Math.max(a.count ?? 0, w.n);
    } else if (HALF.test(w.c)) {
      const more = words.slice(i + 1, i + 3).map((x) => x.c);
      a.level = more[0] === "se" && more[1] && LOTS.test(more[1]) ? "lots" : more[0] === "se" && more[1] === "kam" ? "little" : "half";
    } else if (!a.level && LITTLE.test(w.c)) a.level = "little";
    else if (!a.level && LOTS.test(w.c)) a.level = "lots";
  });
  return a;
}
const hasAmount = (a: FridgeAmount) => a.level !== null || a.people !== null || a.count !== null;

/** Cuts the note where one thing ends and the next begins; speech to text often gives no commas. */
function cut(words: Word[], names: Name[]): Word[][] {
  const out: Word[][] = [];
  let now: Word[] = [];
  const end = () => { if (now.length) out.push(now); now = []; };
  const startsName = (i: number) => names.some((n) => n.from === i);
  const inName = (i: number) => names.some((n) => i > n.from && i < n.to);
  const verb = (w: Word) => LEFT.test(w.c) || STAYS.test(w.c) || ["BE", "WAS", "NEG", "OUT", "NEED", "GOT"].includes(w.tag) || THROWN.test(w.c) || SPOILT.test(w.c);
  // "Dal bachi hai kal ki": whose it is, said last.
  const endsWithDay = (i: number) => !!words[i + 1] && DAY.test(words[i]!.c) && OF.test(words[i + 1]!.c) && (!words[i + 2] || !!words[i + 1]!.stop || JOIN.test(words[i + 2]!.c));
  let ended = false; // the piece has a name and has said what about it
  words.forEach((w, i) => {
    if (JOIN.test(w.c) && !inName(i) && (w.c !== "bas" || now.some(verb))) { end(); ended = false; if (w.stop) end(); return; }
    // "…bacha hai thodi dal bhi hai": the amount before a new name starts the new piece.
    const nextName = startsName(i) || ((LITTLE.test(w.c) || HALF.test(w.c) || LOTS.test(w.c) || w.tag === "NUM") && [1, 2, 3].some((k) => startsName(i + k) && words.slice(i + 1, i + k).every((x) => !verb(x) && !x.stop && !words[i]!.stop)));
    if (ended && nextName && now.some((x) => ["BE", "WAS"].includes(x.tag) || /^(ga[iy]|gay|hua|hui)/.test(x.c))) { end(); ended = false; }
    now.push(w);
    if (names.some((n) => n.to - 1 === i) || verb(w)) ended = true;
    if (w.stop) { end(); ended = false; }
    else if ((w.tag === "BE" || w.tag === "WAS") && !(words[i + 1] && (TRAIL.test(words[i + 1]!.c) || words[i + 1]!.tag === "BE" || endsWithDay(i + 1)))) { end(); ended = false; }
  });
  end();
  return out;
}

/**
 * Reads a note for leftovers. null: it says nothing about them, so the usual rules read all of it.
 * `expected`: the cook was just asked what is left, so names alone are the answer.
 */
export function readLeftovers(
  text: string,
  known: { items: NamedItem[]; dishes?: { id: string; name: string; names: string[] }[]; lately: CookedLately[]; homeWords?: string[]; inFridge?: string[]; today?: IsoDate },
  expected = false,
): LeftNote | null {
  let words: Word[] = wordsWithRoles(text, known.items, known.homeWords).map((w) => ({ ...w, c: short(w.roman) }));
  // "Nahi, sirf rajma": the no is to what was read back.
  if (expected) while (words.length > 1 && /^(nahi|nahin|no|ji|galat|sirf|bas)$/.test(words[0]!.c)) words = words.slice(1);
  if (!words.length) return null;
  const all = namesIn(words, known.lately, known.dishes ?? []);
  const any = (ws: Word[], r: RegExp) => ws.some((w) => r.test(w.c));
  const tag = (ws: Word[], ...t: string[]) => ws.some((w) => t.includes(w.tag));
  if (!expected && !any(words, LEFT) && !any(words, FRIDGE) && !!any(words, THROWN) && !words.some((w, i) => DAY.test(w.c) && OF.test(words[i + 1]?.c ?? "")) && !(any(words, /^(kha|khay[aei]+|khatam|khatm|finished|eaten|khara+b)$/) && all.some((n) => (known.inFridge ?? []).some((x) => x.toLowerCase() === n.found?.name.toLowerCase())))) return null;

  const inFridge = (n: Name) => !!n.found && (known.inFridge ?? []).some((x) => x.toLowerCase() === n.found!.name.toLowerCase());
  const pieces: Piece[] = cut(words, all).map((ws) => {
    const names = all.filter((n) => ws.includes(n.words[0]!));
    const outside = ws.filter((w) => !names.some((n) => n.words.includes(w)));
    const old = ws.some((w, i) => DAY.test(w.c) && (OF.test(ws[i + 1]?.c ?? "") || /^(yesterday's|night's|last)$/.test(w.c)));
    const place = any(ws, FRIDGE);
    const cooked = ws.some((w, i) => LEFT.test(w.c) && /^(hua|hui|hue|huaa|huee|huye)$/.test(ws[i + 1]?.c ?? "")) || any(ws, /^(leftovers?|ba+s[ie]+)$/);
    const strong = old || place || cooked || any(outside, STAYS);
    const neg = outside.some((w) => w.tag === "NEG" && w.roman !== "na");
    const real = names.filter((n) => !n.vague);
    const left = any(outside, LEFT);
    const gone = any(outside, THROWN) || any(outside, SPOILT) || any(outside, FINISHED) || (any(outside, ATE) && !neg);
    const asks = ws.some((w) => w.q) || tag(outside, "KYA", "QW", "HOW", "HOWMANY") || any(outside, /^(bana+(u|oo)n?|kar(u|oo)n?)$/);
    const other = tag(outside, "NEED", "GOT", "LEAVE", "COME", "CANT", "ILL", "GO", "START") || (tag(outside, "THING") && !place);
    const p = (is: Piece["is"], extra: Partial<Piece> = {}): Piece => ({ words: ws, names, is, strong, weak: !strong, ...extra });
    if (asks) return p("rest");
    // "Sabzi zyada ban gayi thi": why there is some left.
    if (tag(outside, "BANA") && any(outside, LOTS) && !neg) return p("skip");
    // "Kisi ne khaya nahi".
    if (!real.length && neg && any(outside, ATE)) return p("skip");
    if (other) return p("rest");
    // "Fridge khali hai", "kuch nahi" to what is left.
    if (place && !real.length && any(outside, /^khali$/)) return p("nothing");
    if (expected && neg && !real.length && !left) return ws.some((w) => w.item) || tag(outside, "THING") ? p("rest") : p("nothing");
    // "Dal nahi bani, kal ki bachi thi".
    if (neg && left && real.length && tag(outside, "BANA")) return p("left");
    if (neg && left && !real.length && ws.some((w) => w.item)) return p("rest");
    if (neg && left) return real.length ? p(strong ? "gone" : "rest") : p("nothing");
    if (expected && neg && real.length && real.every(inFridge)) return p("gone");
    if (neg) return p("rest");
    if (gone) return p("gone");
    if (left) return p("left");
    // "Sabzi banai thi, thodi bach gayi": the next piece says what about it.
    if (tag(outside, "BANA") && tag(outside, "WAS") && real.length) return p("was");
    if (tag(outside, "MAKE", "MAKING", "BANA", "DONE")) return p("rest");
    if (tag(outside, "WAS")) return p(names.length ? "was" : "rest");
    if (strong && (real.length || names.length)) return p("left");
    if (names.length) return p(tag(outside, "BE", "SAB") ? "have" : "names");
    if (place || any(outside, STAYS)) return p("left");
    // Only an amount, or "bhi hai", after a name: it belongs to the piece before.
    if (outside.every((w) => ["FILL", "BE", "BHI", "NUM", "UNIT", "TO", "SAB", "WOH", "LOW", "SOME", "PLENTY", "EXTRA", "ITNA", "YES"].includes(w.tag) || /^s[aei]$/.test(w.c)) && hasAmount(amountIn(outside, "roti"))) return p("names");
    return outside.every((w) => ["FILL", "BE", "WOH", "BHI", "TO"].includes(w.tag) || /^(s[aei]|hu[aei]+|didi)$/.test(w.c)) ? p("skip") : p("rest");
  });

  // "Rajma, thukpa aur kheer": a word nobody knows, in a list of dishes, is a dish too.
  pieces.forEach((p, i) => {
    const lists = (x: Piece | undefined) => !!x && ["names", "left"].includes(x.is) && x.names.some((n) => !n.vague);
    if (p.is !== "rest" || p.words.length > 2 || !lists(pieces[i - 1]) || !lists(pieces[i + 1])) return;
    if (!p.words.every((w) => w.tag === "X" && w.c.length > 2 && !NOT_NAME.test(w.c))) return;
    const name = p.words.map(nice).join(" ");
    p.names = [{ from: -1, to: -1, words: p.words, found: { name: name[0]!.toUpperCase() + name.slice(1), dish_id: null, home_dish_id: null, cooked_on: null, meal: null, amount: none() }, raw: false, vague: false, lately: false }];
    p.is = "names";
  });
  const told = expected || pieces.some((p) => p.is === "left" || (p.strong && (p.is === "gone" || p.is === "was")));
  // "Teen roti aur aadhi dal bachi hai": roti is cooked food, so the dal is too.
  const strong = expected || pieces.some((p) => p.strong && (p.is === "left" || p.is === "gone" || p.is === "was")) || (told && pieces.some((p) => ["left", "names", "have"].includes(p.is) && p.names.some((n) => !n.raw && !n.vague)));
  // A raw thing is stock, unless it was cooked here lately or the note is clearly about cooked food.
  const cookedFood = (n: Name, p: Piece) => (n.vague ? true : !n.raw ? true : n.lately ? true : p.strong || strong);

  const out: LeftNote = { left: [], gone: [], which: null, vague: false, nothing: false, rest: "", maybe_stock: false };
  const rest: string[] = [];
  let was: Name[] = [];
  let sawVague = false;
  let last: { list: LeftoverFound[] } | null = null;
  /** "Kal raat ki sabzi": only what was cooked then, when something was. */
  const narrow = (n: Name): LeftoverFound[] => {
    const near = words.slice(Math.max(0, n.from - 4), n.from).map((w) => w.c);
    const day = known.today && near.some((w) => /^(kal|yesterday|yesterday's)$/.test(w)) ? (o: LeftoverFound) => o.cooked_on! < known.today! : known.today && near.includes("aj") ? (o: LeftoverFound) => o.cooked_on === known.today : null;
    const meal = near.some((w) => /^(ra+t|dinner|night|sha+m)$/.test(w)) ? "dinner" : near.some((w) => /^(dopahar|lunch)$/.test(w)) ? "lunch" : null;
    const keep = (l: LeftoverFound[], t: ((o: LeftoverFound) => boolean) | null) => { const k = t ? l.filter(t) : l; return k.length ? k : l; };
    return keep(keep(n.options ?? [], day), meal ? (o) => o.meal === meal : null);
  };
  const put = (list: LeftoverFound[], n: Name, amount: FridgeAmount) => {
    if (n.options && !n.found) {
      const open = narrow(n).filter((o) => ![...out.left, ...out.gone].some((x) => x.name === o.name));
      const only = open.length === 1 ? open[0]! : null;
      if (only) list.push({ ...only, amount });
      else out.which ??= { words: n.words.map((w) => w.c).join(" "), options: open, amount };
      return;
    }
    const x = { ...n.found!, amount };
    for (const l of [out.left, out.gone]) { const at = l.findIndex((y) => y.name === x.name); if (at >= 0) { if (!hasAmount(x.amount)) x.amount = l[at]!.amount; l.splice(at, 1); } }
    list.push(x);
  };
  const take = (list: LeftoverFound[], p: Piece) => {
    const real = p.names.filter((n) => !n.vague);
    if (real.length === 1) put(list, real[0]!, amountIn(p.words.filter((w) => !real[0]!.words.includes(w)), real[0]!.found?.name ?? ""));
    else if (real.length) {
      // "Dal thodi chawal bahut" or "thodi dal bahut chawal": which side the amounts are on.
      const spans = real.map((n) => ({ n, from: p.words.indexOf(n.words[0]!), to: p.words.indexOf(n.words.at(-1)!) + 1 }));
      const before = hasAmount(amountIn(p.words.slice(0, spans[0]!.from), spans[0]!.n.found?.name ?? ""));
      spans.forEach((s, i) => {
        const near = before ? p.words.slice(i ? spans[i - 1]!.to : 0, s.from) : p.words.slice(s.to, spans[i + 1]?.from ?? p.words.length);
        put(list, s.n, amountIn(near, s.n.found?.name ?? ""));
      });
    }
    last = { list };
  };
  const waiting: Piece[] = [];
  const settle = (list: LeftoverFound[] | null) => { for (const w of waiting.splice(0)) if (list) take(list, w); else rest.push(textOf(w)); };
  for (const p of pieces) {
    const real = p.names.filter((n) => !n.vague);
    let is = p.is;
    if (is === "nothing") { out.nothing = true; continue; }
    if (is === "skip") continue;
    // "Bachi hai" on its own: a raw thing nobody cooked lately is the stock's business.
    if ((is === "left" || is === "gone") && real.length && !real.every((n) => cookedFood(n, p))) is = "rest";
    // Raw, and only a place was said ("paneer fridge mein hai"): there, not left over.
    if (is === "left" && real.length && !any(p.words, LEFT) && real.every((n) => n.raw && n.words.length === 1 && !!n.words[0]!.item && !foodOf(n.words[0]!)) && !p.words.some((w) => DAY.test(w.c))) is = "rest";
    if (is === "gone") {
      if (!real.length && was.length) { for (const n of was) put(out.gone, n, none()); was = []; last = { list: out.gone }; continue; }
      if (!real.length) { if (out.nothing || (told && any(p.words, FINISHED) && tag(p.words, "SAB", "KUCH"))) continue; if (any(p.words, THROWN) && out.gone.length) continue; rest.push(textOf(p)); continue; }
      // "Rajma khatam hai" is the raw rajma, unless it is the old one or it is in the fridge.
      if (!expected && !p.strong && !real.every((n) => inFridge(n) && !n.raw) && !any(p.words, THROWN) && !any(p.words, ATE) && !(told && any(p.words, SPOILT)) && !real.every(inFridge)) { settle(null); rest.push(textOf(p)); continue; }
      // "Rajma khatam", with rajma in the fridge: that one, or the packet.
      if (!expected && !p.strong && any(p.words, FINISHED) && real.some((n) => n.raw)) out.maybe_stock = true;
      settle(out.gone);
      take(out.gone, p);
      continue;
    }
    if (is === "was") { was = real; continue; }
    if (is === "left") {
      if (p.names.some((n) => n.vague)) sawVague = true;
      if (!real.length) {
        if (waiting.length || was.length) {
          const said = amountIn(p.words, was.at(-1)?.found?.name ?? "");
          settle(out.left);
          for (const n of was) put(out.left, n, said);
          was = [];
        }
        // An unknown name: "fridge mein thukpa bacha hai".
        else if (!p.names.length) {
          const x = p.words.filter((w) => w.tag === "X" && !NOT_NAME.test(w.c) && !LEFT.test(w.c) && !FRIDGE.test(w.c) && !STAYS.test(w.c) && !DAY.test(w.c) && !BOWL.test(w.c) && !PEOPLE.test(w.c) && !LOTS.test(w.c) && !HALF.test(w.c) && !LITTLE.test(w.c));
          const raw = p.words.some((w) => w.item);
          if (x.length && x.length <= 3) out.left.push({ name: ((s) => s[0]!.toUpperCase() + s.slice(1))(x.map(nice).join(" ")), dish_id: null, home_dish_id: null, cooked_on: null, meal: null, amount: amountIn(p.words, "") });
          else if (raw) rest.push(textOf(p));
          else if (!out.left.length && (p.names.length || any(p.words, LEFT) || any(p.words, STAYS) || tag(p.words, "BE"))) sawVague = true;
          // "…thodi si bachi hai" after the name.
          else if (out.left.length) { const a = amountIn(p.words, out.left.at(-1)!.name); if (hasAmount(a) && !hasAmount(out.left.at(-1)!.amount)) out.left.at(-1)!.amount = a; }
        }
        continue;
      }
      settle(out.left);
      take(out.left, p);
      if (!p.strong && !strong && real.some((n) => n.raw)) out.maybe_stock = true;
      continue;
    }
    if (is === "have") {
      // In a note about leftovers, "aloo gobi thodi hai" is one more of them; "doodh hai" is not.
      if (told && real.length && real.every((n) => !n.raw || !!foodOf(n.words[0]!) || n.lately)) { settle(out.left); take(out.left, p); }
      else if (!real.length) sawVague ||= told && p.names.length > 0;
      else { settle(null); rest.push(textOf(p)); }
      continue;
    }
    if (is === "names") {
      if (!real.length) {
        if (p.names.length) { sawVague ||= told; continue; }
        // Only an amount: about the last one.
        const l = (last as { list: LeftoverFound[] } | null)?.list.at(-1);
        if (out.which && !hasAmount(out.which.amount)) out.which.amount = amountIn(p.words, "");
        else if (l && !hasAmount(l.amount)) l.amount = amountIn(p.words, l.name);
        continue;
      }
      waiting.push(p);
      continue;
    }
    settle(null);
    rest.push(textOf(p));
  }
  // Names at the end go with what was said before them: "rajma bacha hai, aur thoda chawal bhi".
  const l = last as { list: LeftoverFound[] } | null;
  if (waiting.length) settle(l?.list ?? (expected || told ? out.left : null));
  out.vague = sawVague && !out.left.length && !out.which && !out.gone.length;
  // "Thodi sabzi" when one of the choices was named elsewhere in the note.
  if (out.which) {
    const open = out.which.options.filter((o) => ![...out.left, ...out.gone].some((x) => x.name === o.name));
    if (open.length === 1) out.left.push({ ...open[0]!, amount: out.which.amount });
    out.which = open.length > 1 ? { ...out.which, options: open } : null;
  }
  out.rest = rest.join(", ");
  if (!out.left.length && !out.gone.length && !out.which && !out.vague && !out.nothing) return null;
  return out;
}

const textOf = (p: Piece) => p.words.map((w) => w.raw).join(" ") + (p.words.some((w) => w.q) ? "?" : "");

/** What this home has cooked since yesterday, newest first: what can be left over now. */
export function cookedLately(meals: MealRow[], today: IsoDate, isPast: (m: MealRow) => boolean): CookedLately[] {
  const order = { breakfast: 0, lunch: 1, dinner: 2 } as Record<string, number>;
  return meals
    .filter((m) => m.date <= today && Date.parse(today) - Date.parse(m.date) <= 86_400_000 && !m.no_cooking && !m.not_cooked_at && (m.date < today || !!m.cooked_at || isPast(m)))
    .sort((a, b) => (a.date === b.date ? order[b.meal]! - order[a.meal]! : a.date < b.date ? 1 : -1))
    .flatMap((m) => m.dishes.map((dish) => ({ dish, date: m.date, meal: m.meal })));
}
