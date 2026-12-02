// Pure functions: decide whether a product matches an ingredient, and pick the cheapest match.
import type { Ingredient, Offer } from "./types";

/** Kilograms assumed when only per-kg products are available */
export const BY_WEIGHT_KG = 0.5;

/** Department keywords allowed per ingredient category (any department containing one of them) */
export const CATEGORY_DEPTS: Record<string, string[]> = {
  vegetable: ["fruit & veg"],
  fruit: ["fruit & veg"],
  meat: ["meat", "deli"],
  seafood: ["seafood", "fish"],
  "dairy-egg": ["fridge"],
  "grain-bread": ["bakery", "pantry", "fridge", "world foods"],
  pantry: ["pantry", "fridge", "world foods", "plant based"],
  seasoning: ["pantry", "fridge", "world foods"],
};

/** Departments that never hold a cooking ingredient */
const BLOCKED_DEPTS = ["baby", "pets", "household", "health & body", "cleaning"];

type Rule = Pick<Ingredient, "must" | "exclude"> & Partial<Pick<Ingredient, "category" | "dept" | "min_size" | "kg">>;

function normalise(text: string): string {
  return ` ${text.toLowerCase().replace(/[^a-z0-9&%]+/g, " ").trim()} `;
}

function containsWord(haystack: string, needle: string): boolean {
  const n = normalise(needle).trim();
  if (!n) return false;
  // word-boundary match, allowing a plural "s"/"es" on the last word
  const escaped = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|\\s)${escaped}(s|es)?(\\s|$)`).test(haystack);
}

/** "1.5kg" → 1500, "300ml" → 300, "2l" → 2000, "2 x 125g" → 250. null when unknown. */
export function parseSize(size: string): number | null {
  const s = size.toLowerCase().replace(/\s+/g, "");
  const m = s.match(/^(?:(\d+)x)?(\d+(?:\.\d+)?)(kg|g|ml|l)\b/);
  if (!m) return null;
  const count = m[1] ? Number(m[1]) : 1;
  const n = Number(m[2]);
  const unit = m[3];
  const base = unit === "kg" || unit === "l" ? n * 1000 : n;
  return count * base;
}

function deptAllowed(offer: Offer, rule: Rule): boolean {
  const dept = (offer.dept ?? "").toLowerCase();
  if (!dept) return true; // unknown department: decide by name only
  const trees = dept.split(" | ");
  if (trees.every((t) => BLOCKED_DEPTS.some((b) => t.includes(b)))) return false;
  const allow = rule.dept ?? (rule.category ? CATEGORY_DEPTS[rule.category] : undefined);
  if (!allow || allow.length === 0) return true;
  return trees.some((t) => !BLOCKED_DEPTS.some((b) => t.includes(b)) && allow.some((a) => t.includes(a)));
}

export function matchesIngredient(offer: Offer, rule: Rule): boolean {
  const text = normalise(`${offer.brand} ${offer.name}`);
  if (rule.must.length > 0 && !rule.must.some((w) => containsWord(text, w))) return false;
  if (rule.exclude.some((w) => containsWord(text, w))) return false;
  if (!deptAllowed(offer, rule)) return false;
  if (rule.min_size && !offer.byWeight) {
    const min = parseSize(rule.min_size);
    const got = parseSize(offer.size);
    if (min !== null && got !== null && got < min) return false;
  }
  return true;
}

/**
 * Amount this offer adds to the basket. Per-kg items are counted as `kg` (default BY_WEIGHT_KG),
 * but never less than the smallest amount the store sells (e.g. "min order 1kg").
 */
export function lineCost(offer: Offer, kg = BY_WEIGHT_KG): number {
  const cost = offer.byWeight ? offer.price * Math.max(kg, offer.minKg ?? 0) : offer.price;
  return Math.round(cost * 100) / 100;
}

/**
 * Pick the cheapest product that matches the ingredient and is in stock.
 * Per-kg products are compared as BY_WEIGHT_KG (500g), i.e. what you would pay for a typical amount.
 */
export function pickCheapest(offers: Offer[], rule: Rule): Offer | null {
  const ok = offers.filter((o) => o.inStock && o.price > 0 && matchesIngredient(o, rule));
  if (ok.length === 0) return null;
  const kg = rule.kg ?? BY_WEIGHT_KG;
  return ok.reduce((best, o) => (lineCost(o, kg) < lineCost(best, kg) ? o : best));
}
