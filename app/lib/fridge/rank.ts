// Pure functions: rank recipes for what is in the fridge, and pick nearby stores.
import type { Chain, Ingredient, Recipe, Store } from "./types";
import { CHAINS } from "./types";

export type RankedRecipe = {
  recipe: Recipe;
  /** Ingredients the user already has (staples excluded) */
  usedIds: string[];
  /** Ingredients to buy (staples excluded) */
  missingIds: string[];
};

export const MAX_TIME_MIN = 30;
export const MAX_RESULTS = 10;

/**
 * Recipes that use at least one selected ingredient and take <= 30 min,
 * sorted by fewest ingredients to buy, then most ingredients used, then shortest time.
 */
export function rankRecipes(
  have: Iterable<string>,
  recipes: Recipe[],
  ingredients: Record<string, Ingredient>,
  limit = MAX_RESULTS
): RankedRecipe[] {
  const haveSet = new Set(have);
  const ranked: RankedRecipe[] = [];
  for (const recipe of recipes) {
    if (recipe.time_min > MAX_TIME_MIN) continue;
    const usedIds: string[] = [];
    const missingIds: string[] = [];
    for (const ri of recipe.ingredients) {
      const ing = ingredients[ri.id];
      if (!ing || ing.staple) continue;
      if (haveSet.has(ri.id) || (ing.also ?? []).some((a) => haveSet.has(a))) usedIds.push(ri.id);
      else missingIds.push(ri.id);
    }
    if (usedIds.length === 0) continue;
    ranked.push({ recipe, usedIds, missingIds });
  }
  ranked.sort(
    (a, b) =>
      a.missingIds.length - b.missingIds.length ||
      b.usedIds.length - a.usedIds.length ||
      a.recipe.time_min - b.recipe.time_min ||
      a.recipe.id.localeCompare(b.recipe.id)
  );
  return ranked.slice(0, limit);
}

export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

/** The nearest store of each chain */
export function nearestPerChain(
  lat: number,
  lng: number,
  stores: Store[]
): { store: Store; distanceKm: number }[] {
  const best = new Map<Chain, { store: Store; distanceKm: number }>();
  for (const store of stores) {
    const d = distanceKm(lat, lng, store.lat, store.lng);
    const cur = best.get(store.chain);
    if (!cur || d < cur.distanceKm) best.set(store.chain, { store, distanceKm: d });
  }
  return CHAINS.map((c) => best.get(c)).filter((x): x is { store: Store; distanceKm: number } => !!x);
}
