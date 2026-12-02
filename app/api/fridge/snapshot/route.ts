import { NextRequest } from "next/server";
import ingredientsJson from "@/data/fridge/ingredients.json";
import recipesJson from "@/data/fridge/recipes.json";
import storesJson from "@/data/fridge/stores.json";
import type { Ingredient, Offer, Recipe, Store } from "@/app/lib/fridge/types";
import { pickCheapest } from "@/app/lib/fridge/match";
import { searchStore } from "@/app/lib/fridge/live";

/**
 * Development only: price every recipe ingredient at the given stores, to save as
 * data/fridge/price-snapshot.json (used when live prices are slow or fail).
 * GET /api/fridge/snapshot?stores=pns-riccarton,nw-ilam,ww-church-corner
 */
export async function GET(request: NextRequest) {
  if (process.env.NODE_ENV === "production") return new Response("Not found", { status: 404 });
  const ids = (request.nextUrl.searchParams.get("stores") ?? "").split(",").filter(Boolean);
  const stores = (storesJson as Store[]).filter((s) => ids.includes(s.id));
  const used = new Set((recipesJson as Recipe[]).flatMap((r) => r.ingredients.map((i) => i.id)));
  const ings = (ingredientsJson as Ingredient[]).filter((i) => used.has(i.id) && !i.staple);
  const picks: Record<string, Record<string, Offer | null>> = {};
  for (const store of stores) {
    picks[store.id] = {};
    for (const ing of ings) {
      try {
        picks[store.id][ing.id] = pickCheapest(await searchStore(store, ing.search, 15000), ing);
      } catch {
        picks[store.id][ing.id] = null;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  return Response.json({ savedAt: new Date().toISOString(), picks });
}
