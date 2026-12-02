// Live supermarket prices for the fridge feature (R-1391).
// Woolworths: public search API (no login, prices are not store specific).
// Pak'nSave / New World: guest token from the public website, then store-specific search.
import type { Chain, Ingredient, Offer, Store } from "./types";
import { pickCheapest } from "./match";
import snapshotJson from "@/data/fridge/price-snapshot.json";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36";
export const STORE_TIMEOUT_MS = 8000;
const SEARCH_CACHE_MS = 10 * 60 * 1000;

type Snapshot = { savedAt: string | null; picks: Record<string, Record<string, Offer | null>> };
const snapshot = snapshotJson as Snapshot;

async function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// ---------- Woolworths ----------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normaliseWoolworths(item: any): Offer {
  const p = item.price ?? {};
  const regular: number = p.originalPrice ?? p.salePrice ?? 0;
  const memberOnly = !!p.isClubPrice || !!p.isTargetedOffer;
  const sale: number | undefined = typeof p.salePrice === "number" ? p.salePrice : undefined;
  const price = !memberOnly && sale !== undefined && sale > 0 && sale < regular ? sale : regular;
  return {
    name: item.name ?? "",
    brand: item.brand ?? "",
    size: item.size?.volumeSize ?? item.size?.packageType ?? "",
    price,
    regularPrice: regular,
    onSale: price < regular,
    byWeight: item.unit === "Kg",
    minKg: item.unit === "Kg" && typeof item.quantity?.min === "number" ? item.quantity.min : undefined,
    inStock: item.availabilityStatus ? item.availabilityStatus === "In Stock" : item.stockLevel !== 0,
    imageUrl: item.images?.small ?? item.images?.big ?? "",
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    dept: ((item.departments ?? []) as any[]).map((d) => String(d?.name ?? "")).join(" | ").toLowerCase(),
  };
}

async function searchWoolworths(query: string, ms: number): Promise<Offer[]> {
  const url = new URL("https://www.woolworths.co.nz/api/v1/products");
  url.searchParams.set("target", "search");
  url.searchParams.set("search", query);
  url.searchParams.set("inStockProductsOnly", "false");
  url.searchParams.set("size", "24");
  const res = await fetchWithTimeout(
    url.toString(),
    { headers: { "x-requested-with": "OnlineShopping.WebApp", "user-agent": UA, accept: "application/json" } },
    ms
  );
  if (!res.ok) throw new Error(`Woolworths ${res.status}`);
  const data = await res.json();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const items: any[] = (data?.products?.items ?? []).filter((x: any) => x?.type === "Product");
  return items.map(normaliseWoolworths);
}

// ---------- Foodstuffs (Pak'nSave / New World) ----------

const FS_SITE: Record<"paknsave" | "newworld", { www: string; api: string; banner: string }> = {
  paknsave: { www: "https://www.paknsave.co.nz", api: "https://api-prod.paknsave.co.nz", banner: "PNS" },
  newworld: { www: "https://www.newworld.co.nz", api: "https://api-prod.newworld.co.nz", banner: "NW" },
};

const tokens: Partial<Record<"paknsave" | "newworld", { token: string; expires: number }>> = {};

async function guestToken(chain: "paknsave" | "newworld", ms: number): Promise<string> {
  const cached = tokens[chain];
  if (cached && cached.expires - 60_000 > Date.now()) return cached.token;
  const res = await fetchWithTimeout(
    `${FS_SITE[chain].www}/api/user/get-current-user`,
    { method: "POST", headers: { "user-agent": UA, "content-type": "application/json", accept: "application/json" } },
    ms
  );
  if (!res.ok) throw new Error(`${chain} token ${res.status}`);
  const data = await res.json();
  if (!data?.access_token) throw new Error(`${chain} token missing`);
  const expires = Date.parse(data.expires_time ?? "") || Date.now() + 25 * 60_000;
  tokens[chain] = { token: data.access_token, expires };
  return data.access_token;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normaliseFoodstuffs(hit: any): Offer {
  const regular = (hit.singlePrice?.price ?? 0) / 100;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const promos: any[] = hit.promotions ?? [];
  const open = promos
    .filter(
      (p) =>
        p.cardDependencyFlag === false &&
        p.rewardType === "NEW_PRICE" &&
        (p.threshold ?? 1) === 1 &&
        typeof p.rewardValue === "number"
    )
    .map((p) => p.rewardValue / 100);
  const best = open.length ? Math.min(...open) : regular;
  const price = best > 0 && best < regular ? best : regular;
  const productId: string = hit.productId ?? "";
  const cleanId = productId.replace(/-[A-Z]{2,3}-\d+$/, "");
  const availability: string[] = hit.availability ?? [];
  return {
    name: hit.name ?? "",
    brand: hit.brand ?? "",
    size: hit.displayName ?? "",
    price,
    regularPrice: regular,
    onSale: price < regular,
    byWeight: hit.saleType === "WEIGHT" || (hit.saleType === "BOTH" && /^\s*kg\s*$/i.test(hit.displayName ?? "")),
    inStock: availability.length === 0 || availability.includes("IN_STORE") || availability.includes("ONLINE"),
    imageUrl: cleanId ? `https://a.fsimg.co.nz/product/retail/fan/image/400x400/${cleanId}.png` : "",
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    dept: ((hit.categoryTrees ?? []) as any[])
      .map((c) => [c?.level0, c?.level1].filter(Boolean).join(" > "))
      .join(" | ")
      .toLowerCase(),
  };
}

async function searchFoodstuffs(
  chain: "paknsave" | "newworld",
  storeId: string,
  query: string,
  ms: number
): Promise<Offer[]> {
  const token = await guestToken(chain, ms);
  const site = FS_SITE[chain];
  const body = {
    algoliaQuery: {
      attributesToHighlight: [],
      attributesToRetrieve: ["productID", "Type", "sponsored"],
      facets: [],
      filters: `stores:${storeId}`,
      hitsPerPage: 30,
      page: 0,
      query,
      analyticsTags: ["fs#WEB:desktop"],
    },
    algoliaFacetQueries: [],
    storeId,
    hitsPerPage: 30,
    page: 0,
    sortOrder: "SI_POPULARITY_ASC",
    tobaccoQuery: false,
    precisionMedia: { adDomain: "SEARCH_PAGE", adPositions: [], publishImpressionEvent: false, disableAds: true },
    banner: site.banner,
  };
  const res = await fetchWithTimeout(
    `${site.api}/v1/edge/search/paginated/products`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        origin: site.www,
        referer: `${site.www}/`,
        "user-agent": UA,
      },
      body: JSON.stringify(body),
    },
    ms
  );
  if (res.status === 401) delete tokens[chain];
  if (!res.ok) throw new Error(`${chain} ${res.status}`);
  const data = await res.json();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return ((data?.products ?? []) as any[]).map(normaliseFoodstuffs);
}

// ---------- per-store lookup with cache and snapshot fallback ----------

const searchCache = new Map<string, { at: number; offers: Offer[] }>();

export async function searchStore(store: Store, query: string, ms = STORE_TIMEOUT_MS): Promise<Offer[]> {
  const key = `${store.chain}:${store.storeId ?? "-"}:${query.toLowerCase()}`;
  const hit = searchCache.get(key);
  if (hit && Date.now() - hit.at < SEARCH_CACHE_MS) return hit.offers;
  let offers: Offer[];
  if (store.chain === "woolworths") offers = await searchWoolworths(query, ms);
  else offers = await searchFoodstuffs(store.chain, store.storeId ?? "", query, ms);
  searchCache.set(key, { at: Date.now(), offers });
  return offers;
}

/** Search with the main query; if nothing matches, try the other queries one by one */
export async function pickWithFallback(store: Store, ing: Ingredient, ms = STORE_TIMEOUT_MS): Promise<Offer | null> {
  for (const q of [ing.search, ...(ing.search_alt ?? [])]) {
    const pick = pickCheapest(await searchStore(store, q, ms), ing);
    if (pick) return pick;
  }
  return null;
}

export type StorePicks = {
  picks: Record<string, Offer | null>;
  source: "live" | "snapshot" | "error";
  snapshotAt?: string;
  error?: string;
};

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms)),
  ]);
}

export function snapshotPicks(store: Store, ingredientIds: string[]): StorePicks | null {
  const saved = snapshot.picks?.[store.id];
  if (!saved || !snapshot.savedAt) return null;
  if (!ingredientIds.every((id) => id in saved)) return null;
  const picks: Record<string, Offer | null> = {};
  for (const id of ingredientIds) picks[id] = saved[id];
  return { picks, source: "snapshot", snapshotAt: snapshot.savedAt };
}

/** Price every ingredient at one store. Falls back to saved prices if live lookup fails or is slow. */
export async function priceStore(store: Store, ingredients: Ingredient[], ms = STORE_TIMEOUT_MS): Promise<StorePicks> {
  try {
    const entries = await withTimeout(
      Promise.all(
        ingredients.map(async (ing) => [ing.id, await pickWithFallback(store, ing, ms)] as const)
      ),
      ms
    );
    return { picks: Object.fromEntries(entries), source: "live" };
  } catch (e) {
    const fallback = snapshotPicks(
      store,
      ingredients.map((i) => i.id)
    );
    if (fallback) return { ...fallback, error: String((e as Error).message ?? e) };
    return { picks: {}, source: "error", error: String((e as Error).message ?? e) };
  }
}

export const CHAIN_LABEL: Record<Chain, string> = {
  woolworths: "Woolworths",
  paknsave: "PAK'nSAVE",
  newworld: "New World",
};
