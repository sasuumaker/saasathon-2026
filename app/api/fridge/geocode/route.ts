import { NextRequest } from "next/server";

// Address -> position, using OpenStreetMap's free search (no API key).
// Usage policy: identify the app and keep requests low; results are cached in memory.
const UA = "FridgeMate/0.1 (hackathon demo; https://fridgemate-five.vercel.app)";
const cache = new Map<string, { label: string; lat: number; lng: number } | null>();

/** GET /api/fridge/geocode?q=12 Example Street, Riccarton */
export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 200);
  if (q.length < 3) return Response.json({ error: "address too short" }, { status: 400 });
  const key = q.toLowerCase();
  if (cache.has(key)) {
    const hit = cache.get(key);
    return hit ? Response.json(hit) : Response.json({ error: "not found" }, { status: 404 });
  }
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("countrycodes", "nz");
  url.searchParams.set("limit", "1");
  // prefer Christchurch when the address is ambiguous
  url.searchParams.set("viewbox", "172.40,-43.40,172.80,-43.65");
  url.searchParams.set("q", q);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return Response.json({ error: `lookup failed (${res.status})` }, { status: 502 });
    const data = (await res.json()) as { display_name: string; lat: string; lon: string }[];
    const first = data[0];
    const result = first
      ? { label: first.display_name.split(",").slice(0, 3).join(",").trim(), lat: Number(first.lat), lng: Number(first.lon) }
      : null;
    cache.set(key, result);
    return result ? Response.json(result) : Response.json({ error: "not found" }, { status: 404 });
  } catch {
    return Response.json({ error: "lookup failed" }, { status: 502 });
  }
}
