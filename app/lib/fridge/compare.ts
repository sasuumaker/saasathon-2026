// Pure function: build baskets per store and decide which single store is cheapest.
import type { CompareResult, PickedItem, Store, StoreBasket } from "./types";
import { lineCost } from "./match";
import type { Offer } from "./types";

export type StoreOffers = {
  store: Store;
  distanceKm: number;
  /** ingredientId → picked offer (null = not found at this store) */
  picks: Record<string, Offer | null>;
  source: StoreBasket["source"];
  snapshotAt?: string;
  error?: string;
};

export function buildBasket(missingIds: string[], so: StoreOffers, kgById: Record<string, number> = {}): StoreBasket {
  const items: PickedItem[] = missingIds.map((id) => {
    const offer = so.picks[id] ?? null;
    return { ingredientId: id, offer, lineTotal: offer ? lineCost(offer, kgById[id]) : 0 };
  });
  const total = Math.round(items.reduce((s, i) => s + i.lineTotal, 0) * 100) / 100;
  const missing = items.filter((i) => !i.offer).map((i) => i.ingredientId);
  return {
    store: so.store,
    distanceKm: so.distanceKm,
    items,
    total,
    foundCount: items.length - missing.length,
    missingIds: missing,
    source: so.source,
    snapshotAt: so.snapshotAt,
    error: so.error,
  };
}

/**
 * Sort baskets: stores with no prices last; then more ingredients found first;
 * then cheaper total; then nearer.
 * Ingredients that no store has are ignored when counting "complete".
 */
export function compareStores(
  missingIds: string[],
  storeOffers: StoreOffers[],
  kgById: Record<string, number> = {}
): CompareResult {
  const baskets = storeOffers.map((so) => buildBasket(missingIds, so, kgById));
  const priced = baskets.filter((b) => b.source !== "error");
  const notFoundAnywhere = missingIds.filter((id) => priced.every((b) => b.missingIds.includes(id)));

  baskets.sort(
    (a, b) =>
      Number(a.source === "error") - Number(b.source === "error") ||
      b.foundCount - a.foundCount ||
      a.total - b.total ||
      a.distanceKm - b.distanceKm
  );

  // For stores that miss something: add the cheapest price of each missing item found elsewhere,
  // so the total can be compared fairly with stores that have everything
  for (const b of priced) {
    const fillable = b.missingIds.filter((id) => !notFoundAnywhere.includes(id));
    if (fillable.length === 0) continue;
    let extra = 0;
    for (const id of fillable) {
      const prices = priced
        .filter((o) => o !== b)
        .map((o) => o.items.find((i) => i.ingredientId === id))
        .filter((i): i is PickedItem => !!i && !!i.offer)
        .map((i) => i.lineTotal);
      extra += Math.min(...prices);
    }
    b.withOtherStores = Math.round((b.total + extra) * 100) / 100;
  }

  const want = missingIds.length - notFoundAnywhere.length;
  const complete = baskets.filter((b) => b.source !== "error" && b.foundCount === want);
  const savingVsSecond =
    complete.length >= 2 && baskets[0] === complete[0]
      ? Math.round((complete[1].total - complete[0].total) * 100) / 100
      : null;

  return { baskets, notFoundAnywhere, savingVsSecond };
}
