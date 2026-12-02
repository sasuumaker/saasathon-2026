// Types for the fridge → recipe → cheapest single store feature (R-1391)

export type Chain = "woolworths" | "paknsave" | "newworld";

export const CHAINS: Chain[] = ["woolworths", "paknsave", "newworld"];

export type Ingredient = {
  id: string;
  name_en: string;
  name_ja: string;
  category: string;
  /** Basic seasonings assumed to be at home (salt, pepper, oil, soy sauce, sugar) */
  staple: boolean;
  /** Shown in the "what's in your fridge" picker */
  fridge: boolean;
  /** Query sent to the supermarket search */
  search: string;
  /** Other queries tried in order when the main one finds nothing at a store */
  search_alt?: string[];
  /** Product name (lowercased) must contain at least one of these */
  must: string[];
  /** Product name (lowercased) must contain none of these */
  exclude: string[];
  /** Supermarket department keywords the product must be in (overrides the category default) */
  dept?: string[];
  /** Other ingredient ids that count as having this one (e.g. uncooked rice for cooked rice) */
  also?: string[];
  /** Kilograms bought when the product is sold per kg (default 0.5) */
  kg?: number;
  /** Smallest pack to consider, e.g. "1l" or "500g" (skips tiny packs such as 300ml milk) */
  min_size?: string;
};

export type RecipeIngredient = { id: string; qty_en: string; qty_ja: string };

export type Recipe = {
  id: string;
  name_en: string;
  name_ja: string;
  cuisine: string;
  time_min: number;
  servings: number;
  ingredients: RecipeIngredient[];
  steps_en: string[];
  steps_ja: string[];
};

export type Store = {
  id: string;
  chain: Chain;
  name: string;
  address: string;
  lat: number;
  lng: number;
  /** Foodstuffs (Pak'nSave / New World) store UUID. null for Woolworths */
  storeId: string | null;
};

export type District = {
  id: string;
  name_en: string;
  name_ja: string;
  lat: number;
  lng: number;
};

/** One product as returned by a supermarket search, normalised across chains */
export type Offer = {
  name: string;
  brand: string;
  size: string;
  /** Price the shopper pays without a member card (NZD) */
  price: number;
  /** Regular shelf price (NZD) */
  regularPrice: number;
  onSale: boolean;
  /** Sold per kg (price is per kg) */
  byWeight: boolean;
  inStock: boolean;
  imageUrl: string;
  /** Smallest amount you can buy for per-kg products (kg) */
  minKg?: number;
  /** Department / category names from the supermarket, lowercased, joined with " | " ("" = unknown) */
  dept: string;
};

/** The product chosen for one ingredient at one store */
export type PickedItem = {
  ingredientId: string;
  offer: Offer | null;
  /** Amount added to the basket total for this ingredient */
  lineTotal: number;
};

export type StoreBasket = {
  store: Store;
  distanceKm: number;
  items: PickedItem[];
  total: number;
  foundCount: number;
  missingIds: string[];
  /** "live" = fetched now, "snapshot" = saved prices, "error" = no prices */
  source: "live" | "snapshot" | "error";
  /**
   * Only when items are missing here: this store's total plus the cheapest price of each
   * missing item at the other stores (= what you pay if you also go to a second store)
   */
  withOtherStores?: number;
  snapshotAt?: string;
  error?: string;
};

export type CompareResult = {
  baskets: StoreBasket[]; // sorted: best first
  /** Ingredients not found at any of the compared stores */
  notFoundAnywhere: string[];
  /** Difference between the best and the second basket (only when both are complete) */
  savingVsSecond: number | null;
};
