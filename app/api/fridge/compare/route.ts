import { NextRequest } from "next/server";
import ingredientsJson from "@/data/fridge/ingredients.json";
import storesJson from "@/data/fridge/stores.json";
import districtsJson from "@/data/fridge/districts.json";
import type { District, Ingredient, Store } from "@/app/lib/fridge/types";
import { nearestPerChain } from "@/app/lib/fridge/rank";
import { compareStores } from "@/app/lib/fridge/compare";
import { priceStore } from "@/app/lib/fridge/live";

const ingredients = ingredientsJson as Ingredient[];
const stores = storesJson as Store[];
const districts = districtsJson as District[];
const byId = new Map(ingredients.map((i) => [i.id, i]));

const MAX_ITEMS = 10;

/**
 * POST /api/fridge/compare
 * body: { missing: string[] (ingredient ids), lat: number, lng: number }  (or district: string)
 * Prices the missing ingredients at the nearest store of each chain and returns
 * which single store is cheapest for all of them.
 */
export async function POST(request: NextRequest) {
  let body: { missing?: unknown; district?: unknown; lat?: unknown; lng?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid JSON" }, { status: 400 });
  }
  const district = districts.find((d) => d.id === body.district);
  const lat = typeof body.lat === "number" ? body.lat : district?.lat;
  const lng = typeof body.lng === "number" ? body.lng : district?.lng;
  // New Zealand only
  if (lat === undefined || lng === undefined || !(lat > -48 && lat < -34 && lng > 166 && lng < 179)) {
    return Response.json({ error: "location must be lat/lng in New Zealand or a known district" }, { status: 400 });
  }
  if (!Array.isArray(body.missing)) return Response.json({ error: "missing must be an array" }, { status: 400 });

  const wanted = [...new Set(body.missing.filter((x): x is string => typeof x === "string"))]
    .map((id) => byId.get(id))
    .filter((x): x is Ingredient => !!x)
    .slice(0, MAX_ITEMS);
  if (wanted.length === 0) return Response.json({ error: "no known ingredients" }, { status: 400 });

  const near = nearestPerChain(lat, lng, stores);
  const started = Date.now();
  const storeOffers = await Promise.all(
    near.map(async ({ store, distanceKm }) => ({ store, distanceKm, ...(await priceStore(store, wanted)) }))
  );
  const result = compareStores(
    wanted.map((w) => w.id),
    storeOffers,
    Object.fromEntries(wanted.filter((w) => w.kg).map((w) => [w.id, w.kg as number]))
  );
  return Response.json({ location: { lat, lng }, ...result, elapsedMs: Date.now() - started });
}
