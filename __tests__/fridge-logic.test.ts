import { matchesIngredient, pickCheapest, lineCost } from "@/app/lib/fridge/match";
import { rankRecipes, nearestPerChain } from "@/app/lib/fridge/rank";
import { compareStores, type StoreOffers } from "@/app/lib/fridge/compare";
import { normaliseFoodstuffs, normaliseWoolworths } from "@/app/lib/fridge/live";
import type { Ingredient, Offer, Recipe, Store } from "@/app/lib/fridge/types";

const offer = (name: string, price: number, extra: Partial<Offer> = {}): Offer => ({
  name,
  brand: "",
  size: "",
  price,
  regularPrice: price,
  onSale: false,
  byWeight: false,
  inStock: true,
  imageUrl: "",
  dept: "",
  ...extra,
});

const ing = (id: string, extra: Partial<Ingredient> = {}): Ingredient => ({
  id,
  name_en: id,
  name_ja: id,
  category: "x",
  staple: false,
  fridge: true,
  search: id,
  must: [id],
  exclude: [],
  ...extra,
});

describe("matchesIngredient / pickCheapest", () => {
  const garlic = { must: ["garlic"], exclude: ["crusher", "butter", "bread", "aioli", "salt"] };

  test("rejects tools and prepared foods found by a raw search", () => {
    expect(matchesIngredient(offer("chelsea winter garlic crusher stainless steel", 11), garlic)).toBe(false);
    expect(matchesIngredient(offer("westgold butter garlic & parsley", 3.69), garlic)).toBe(false);
    expect(matchesIngredient(offer("Crushed Garlic", 2.15), garlic)).toBe(true);
  });

  test("must words match whole words and plurals only", () => {
    expect(matchesIngredient(offer("Free Range Eggs 12pk", 9), { must: ["egg"], exclude: [] })).toBe(true);
    expect(matchesIngredient(offer("Eggplant", 3), { must: ["egg"], exclude: [] })).toBe(false);
  });

  test("picks the cheapest matching in-stock pack", () => {
    const offers = [
      offer("Crushed Garlic 380g", 5.99),
      offer("Crushed Garlic 230g", 2.15),
      offer("Garlic crusher", 1.0),
      offer("Garlic Bulb", 1.5, { inStock: false }),
    ];
    expect(pickCheapest(offers, garlic)?.name).toBe("Crushed Garlic 230g");
  });

  test("per-kg products are compared as 0.5kg against packs", () => {
    const chicken = { must: ["chicken thigh"], exclude: [] };
    expect(pickCheapest([offer("Chicken Thigh kg", 10.99, { byWeight: true }), offer("Chicken Thighs 4kg", 32.49)], chicken)?.name).toBe(
      "Chicken Thigh kg"
    );
    const onlyKg = pickCheapest([offer("Chicken Thigh kg", 10.99, { byWeight: true })], chicken)!;
    expect(lineCost(onlyKg)).toBe(5.5);
  });

  test("per-kg items use the ingredient's amount but never less than the store's minimum order", () => {
    const minOrder = offer("Chicken Thighs Boneless", 16.99, { byWeight: true, minKg: 1 });
    expect(lineCost(minOrder)).toBe(16.99);
    const ginger = offer("Fresh Ginger", 9.99, { byWeight: true });
    expect(lineCost(ginger, 0.05)).toBe(0.5);
    expect(pickCheapest([ginger, offer("Ginger Paste", 3.5)], { must: ["ginger"], exclude: [], kg: 0.05 })?.name).toBe("Fresh Ginger");
  });

  test("returns null when nothing matches", () => {
    expect(pickCheapest([offer("Sauvignon Blanc", 17.99)], { must: ["dashi"], exclude: [] })).toBeNull();
  });
});

describe("department and pack size rules", () => {
  test("baby food and cleaning products are rejected even when the name matches", () => {
    const carrot = { must: ["carrot"], exclude: [], category: "vegetable" };
    expect(matchesIngredient(offer("Carrots Red Lentil & Cheddar 8+ Months", 1.89, { dept: "baby & toddler > baby & toddler food" }), carrot)).toBe(false);
    expect(matchesIngredient(offer("Carrots", 2.49, { dept: "fruit & vegetables > vegetables" }), carrot)).toBe(true);
    expect(matchesIngredient(offer("Lemon Dishwashing Liquid", 2.99, { dept: "household & cleaning > dishwashing" }), { must: ["lemon"], exclude: [], category: "fruit" })).toBe(false);
  });

  test("canned products are not picked for a fresh vegetable", () => {
    const capsicum = { must: ["capsicum"], exclude: [], category: "vegetable" };
    expect(matchesIngredient(offer("Diced Tomatoes With Capsicum", 1.09, { dept: "pantry > canned foods & packets" }), capsicum)).toBe(false);
  });

  test("min_size skips tiny packs", () => {
    const milk = { must: ["milk"], exclude: [], category: "dairy-egg", min_size: "1l" };
    expect(pickCheapest([offer("Original Milk", 1.65, { size: "300ml" }), offer("Standard Milk", 3.99, { size: "2l" })], milk)?.name).toBe("Standard Milk");
  });
});

describe("rankRecipes", () => {
  const ingredients = Object.fromEntries(
    [ing("egg"), ing("rice"), ing("chicken"), ing("onion"), ing("mirin", { fridge: false }), ing("soy-sauce", { staple: true })].map((i) => [i.id, i])
  );
  const r = (id: string, ids: string[], time = 20): Recipe => ({
    id,
    name_en: id,
    name_ja: id,
    cuisine: "japanese",
    time_min: time,
    servings: 2,
    ingredients: ids.map((x) => ({ id: x, qty_en: "", qty_ja: "" })),
    steps_en: [],
    steps_ja: [],
  });
  const recipes = [
    r("oyakodon", ["chicken", "egg", "onion", "rice", "mirin", "soy-sauce"]),
    r("tkg", ["egg", "rice", "soy-sauce"], 5),
    r("slow-stew", ["chicken", "onion"], 90),
    r("onion-soup", ["onion"]),
  ];

  test("fewest items to buy first; staples are never counted as missing", () => {
    const out = rankRecipes(["egg", "rice", "chicken"], recipes, ingredients);
    expect(out.map((x) => x.recipe.id)).toEqual(["tkg", "oyakodon"]);
    expect(out[0].missingIds).toEqual([]);
    expect(out[1].missingIds).toEqual(["onion", "mirin"]);
  });

  test("an ingredient listed in 'also' counts as having it (uncooked rice for cooked rice)", () => {
    const withAlso = { ...ingredients, "cooked-rice": ing("cooked-rice", { also: ["rice"] }) };
    const out = rankRecipes(["egg", "rice"], [r("tkg2", ["egg", "cooked-rice", "soy-sauce"], 5)], withAlso);
    expect(out[0].missingIds).toEqual([]);
    expect(out[0].usedIds).toEqual(["egg", "cooked-rice"]);
  });

  test("excludes recipes over 30 min and recipes that use nothing you have", () => {
    const out = rankRecipes(["chicken"], recipes, ingredients);
    expect(out.map((x) => x.recipe.id)).toEqual(["oyakodon"]);
  });
});

describe("nearestPerChain", () => {
  const s = (id: string, chain: Store["chain"], lat: number, lng: number): Store => ({ id, chain, name: id, address: "", lat, lng, storeId: null });
  test("one store per chain, the nearest one", () => {
    const stores = [s("ww-far", "woolworths", -43.6, 172.6), s("ww-near", "woolworths", -43.531, 172.59), s("pns-a", "paknsave", -43.53, 172.6), s("nw-a", "newworld", -43.52, 172.57)];
    const out = nearestPerChain(-43.53, 172.593, stores);
    expect(out.map((x) => x.store.id)).toEqual(["ww-near", "pns-a", "nw-a"]);
  });
});

describe("compareStores", () => {
  const st = (id: string): Store => ({ id, chain: "paknsave", name: id, address: "", lat: 0, lng: 0, storeId: "x" });
  const so = (id: string, picks: Record<string, Offer | null>, extra: Partial<StoreOffers> = {}): StoreOffers => ({
    store: st(id),
    distanceKm: 1,
    picks,
    source: "live",
    ...extra,
  });

  test("normal: the cheapest store that has everything wins, with saving vs second", () => {
    const res = compareStores(["mirin", "onion"], [
      so("a", { mirin: offer("Mirin", 8.79), onion: offer("Onion", 1) }),
      so("b", { mirin: offer("Mirin", 2.99), onion: offer("Onion", 1.5) }),
    ]);
    expect(res.baskets[0].store.id).toBe("b");
    expect(res.baskets[0].total).toBe(4.49);
    expect(res.savingVsSecond).toBe(5.3);
    expect(res.notFoundAnywhere).toEqual([]);
  });

  test("a store that has everything beats a cheaper store that is missing an item", () => {
    const res = compareStores(["mirin", "onion"], [so("cheap-but-missing", { mirin: null, onion: offer("Onion", 1) }), so("full", { mirin: offer("Mirin", 5), onion: offer("Onion", 1.2) })]);
    expect(res.baskets[0].store.id).toBe("full");
    expect(res.baskets[1].missingIds).toEqual(["mirin"]);
    // the cheaper-looking store costs more once the missing mirin is bought elsewhere
    expect(res.baskets[1].total).toBe(1);
    expect(res.baskets[1].withOtherStores).toBe(6);
    expect(res.baskets[0].withOtherStores).toBeUndefined();
  });

  test("abnormal: an item no store has is reported and does not block the comparison", () => {
    const res = compareStores(["mitsuba", "onion"], [so("a", { mitsuba: null, onion: offer("Onion", 1) }), so("b", { mitsuba: null, onion: offer("Onion", 2) })]);
    expect(res.notFoundAnywhere).toEqual(["mitsuba"]);
    expect(res.baskets[0].store.id).toBe("a");
    expect(res.savingVsSecond).toBe(1);
  });

  test("abnormal: a store whose prices failed goes last", () => {
    const res = compareStores(["onion"], [so("down", {}, { source: "error", error: "timeout" }), so("ok", { onion: offer("Onion", 3) })]);
    expect(res.baskets.map((b) => b.store.id)).toEqual(["ok", "down"]);
    expect(res.savingVsSecond).toBeNull();
  });
});

describe("normalise prices without member cards", () => {
  test("Woolworths: club price is ignored, normal special is used", () => {
    const club = normaliseWoolworths({ name: "x", price: { originalPrice: 10, salePrice: 7, isClubPrice: true }, availabilityStatus: "In Stock" });
    expect(club.price).toBe(10);
    const special = normaliseWoolworths({ name: "x", price: { originalPrice: 10, salePrice: 8, isClubPrice: false }, availabilityStatus: "In Stock", unit: "Each" });
    expect(special.price).toBe(8);
    expect(special.onSale).toBe(true);
  });

  test("Foodstuffs: Clubcard-only promotions are ignored", () => {
    const card = normaliseFoodstuffs({ name: "Butter", singlePrice: { price: 939 }, promotions: [{ rewardValue: 799, rewardType: "NEW_PRICE", threshold: 1, cardDependencyFlag: true }], availability: ["IN_STORE"] });
    expect(card.price).toBe(9.39);
    const open = normaliseFoodstuffs({ name: "Butter", singlePrice: { price: 939 }, promotions: [{ rewardValue: 799, rewardType: "NEW_PRICE", threshold: 1, cardDependencyFlag: false }], availability: ["IN_STORE"], saleType: "UNITS" });
    expect(open.price).toBe(7.99);
    const multi = normaliseFoodstuffs({ name: "Butter", singlePrice: { price: 939 }, promotions: [{ rewardValue: 1500, rewardType: "NEW_PRICE", threshold: 2, cardDependencyFlag: false }] });
    expect(multi.price).toBe(9.39);
  });
});

describe("priceStore falls back to saved prices", () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  test("when the supermarket cannot be reached, saved prices are used and marked as such", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { priceStore } = require("@/app/lib/fridge/live");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const stores: Store[] = require("@/data/fridge/stores.json");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ingredients: Ingredient[] = require("@/data/fridge/ingredients.json");
    global.fetch = jest.fn().mockRejectedValue(new Error("network down")) as unknown as typeof fetch;
    const store = stores.find((s) => s.id === "pns-riccarton")!;
    const onion = ingredients.find((i) => i.id === "onion")!;
    const res = await priceStore(store, [onion], 500);
    expect(res.source).toBe("snapshot");
    expect(res.picks.onion?.name).toBeTruthy();
    expect(res.snapshotAt).toBeTruthy();
  });

  test("a store with no saved prices reports an error instead of a wrong total", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { priceStore } = require("@/app/lib/fridge/live");
    global.fetch = jest.fn().mockRejectedValue(new Error("network down")) as unknown as typeof fetch;
    const store: Store = { id: "pns-nowhere", chain: "paknsave", name: "x", address: "", lat: 0, lng: 0, storeId: "x" };
    const res = await priceStore(store, [ing("onion")], 500);
    expect(res.source).toBe("error");
  });
});
