"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import ingredientsJson from "@/data/fridge/ingredients.json";
import recipesJson from "@/data/fridge/recipes.json";
import storesJson from "@/data/fridge/stores.json";
import aliasesJson from "@/data/fridge/aliases.json";
import type { CompareResult, Ingredient, Recipe, Store, StoreBasket } from "@/app/lib/fridge/types";
import { nearestPerChain, rankRecipes, type RankedRecipe } from "@/app/lib/fridge/rank";
import { buildAliasIndex, parseFridgeText } from "@/app/lib/fridge/parse";

type Lang = "en" | "ja";
type Place = { lat: number; lng: number; label: string };
type LocMode = "here" | "home";

const ingredients = ingredientsJson as Ingredient[];
const recipes = recipesJson as Recipe[];
const stores = storesJson as Store[];
const ingById: Record<string, Ingredient> = Object.fromEntries(ingredients.map((i) => [i.id, i]));
const aliasIndex = buildAliasIndex(ingredients, aliasesJson as Record<string, string | string[]>);
const HOME_KEY = "fridgemate.home";
/** Farther than this from every store = outside the area we cover */
const COVER_KM = 25;

const TEXT = {
  tagline: {
    en: "Type what's in your fridge. Get easy recipes. Buy the rest at ONE store — the cheapest near you.",
    ja: "冷蔵庫にある物を入力するだけ。手軽な料理と、足りない物が一番安くそろう近くのスーパー1店が分かります。",
  },
  step1: { en: "1. What's in your fridge?", ja: "1. 冷蔵庫にある物を入力" },
  placeholder: { en: "e.g. eggs, onion, chicken, rice", ja: "例: 卵、玉ねぎ、鶏肉、ごはん" },
  example: { en: "Try an example", ja: "例を入れる" },
  exampleText: { en: "eggs, onion, chicken, rice", ja: "卵、玉ねぎ、鶏肉、ごはん" },
  clear: { en: "Clear", ja: "消す" },
  found: { en: "Found", ja: "読み取った材料" },
  unknown: { en: "Not in our recipes yet", ja: "まだ料理の一覧に無い物" },
  shopNear: { en: "Shop near", ja: "どこの近くで買う？" },
  locHere: { en: "Current location", ja: "現在地" },
  locHome: { en: "Home address", ja: "自宅の住所" },
  locating: { en: "Finding your location…", ja: "現在地を調べています…" },
  locDenied: { en: "Couldn't get your location. Use your home address instead.", ja: "現在地を取れませんでした。自宅の住所を使ってください。" },
  hereOk: { en: "Using your current location", ja: "現在地を使っています" },
  homePlaceholder: { en: "Your address in Christchurch", ja: "クライストチャーチの自宅の住所" },
  setHome: { en: "Set", ja: "設定" },
  searching: { en: "Looking up…", ja: "住所を調べています…" },
  homeNotFound: { en: "Address not found. Try adding the suburb.", ja: "住所が見つかりません。地区名を足してみてください。" },
  change: { en: "Change", ja: "変更" },
  savedHere: { en: "Saved only in this browser.", ja: "住所はこのブラウザの中だけに保存します。" },
  nearest: { en: "Nearest stores", ja: "近くの店" },
  far: {
    en: "FridgeMate covers Christchurch supermarkets for now. The nearest one is {km} km away.",
    ja: "今はクライストチャーチのスーパーだけです。一番近い店まで {km} km あります。",
  },
  needLocation: { en: "Choose current location or home address above to compare stores.", ja: "店を比較するには、上で現在地か自宅の住所を選んでください。" },
  step2: { en: "2. Recipes you can make in 30 min", ja: "2. 30分以内で作れる料理" },
  pickSome: { en: "Type a few ingredients to see recipes.", ja: "材料を入力すると、料理の候補が出ます。" },
  noRecipe: { en: "No recipe uses these yet. Try adding another ingredient.", ja: "この組み合わせで作れる料理がありません。材料を足してみてください。" },
  youHave: { en: "You have", ja: "使う手持ち" },
  toBuy: { en: "To buy", ja: "買う物" },
  nothingToBuy: { en: "No shopping needed!", ja: "買い物なしで作れます" },
  min: { en: "min", ja: "分" },
  step3: { en: "3. Cheapest single store for the rest", ja: "3. 足りない物が一番安くそろう店" },
  checking: { en: "Checking live prices at 3 nearby stores…", ja: "近くの3店で、今の値段を調べています…" },
  best: { en: "Best store", ja: "一番安い店" },
  allItems: { en: "has everything", ja: "で全部そろう" },
  cheaperBy: { en: "cheaper than the next store", ja: "2位の店より安い" },
  missingAt: { en: "Not found at this store", ja: "この店で見つからなかった物" },
  cantAll: { en: "Can't buy everything here", ja: "この店では全部そろわない" },
  missingShort: { en: "missing", ja: "品なし" },
  partTotal: { en: "{x} of {y} items:", ja: "{y}品のうち{x}品で" },
  withOther: { en: "Buying the rest at another store too: about", ja: "足りない物をほかの店でも買うと約" },
  notFoundAnywhere: { en: "Not found at any nearby store", ja: "近くの3店のどこでも見つからなかった物" },
  kmAway: { en: "km away", ja: "km" },
  livePrice: { en: "Live price", ja: "今の値段" },
  wwOnline: { en: "Live Woolworths online price", ja: "Woolworths のオンラインの今の値段" },
  snapshot: { en: "Saved price from", ja: "保存した値段" },
  noPrice: { en: "Prices unavailable right now", ja: "今は値段を取れません" },
  perKg: { en: "sold per kg, counted as", ja: "量り売り。計算した量" },
  directions: { en: "Directions in Google Maps", ja: "Google マップで道順を見る" },
  steps: { en: "How to cook", ja: "作り方" },
  noShop: { en: "You already have everything (basic seasonings assumed). Enjoy!", ja: "全部そろっています（基本の調味料は家にある前提）。" },
  staples: { en: "Salt, pepper, oil, soy sauce and sugar are assumed to be at home.", ja: "塩・こしょう・油・醤油・砂糖は家にある前提です。" },
  error: { en: "Could not compare prices. Please try again.", ja: "値段を比較できませんでした。もう一度試してください。" },
  sale: { en: "Special", ja: "特売" },
};

function t(key: keyof typeof TEXT, lang: Lang) {
  return TEXT[key][lang];
}
const ingName = (id: string, lang: Lang) => (lang === "ja" ? ingById[id]?.name_ja : ingById[id]?.name_en) ?? id;
const money = (n: number) => `$${n.toFixed(2)}`;
// Capitalise words only after a space or "(" so "brink's" stays "Brink's", not "Brink'S"
const titleCase = (s: string) => s.replace(/(^|[\s(&])(\p{Ll})/gu, (_m, pre: string, c: string) => pre + c.toUpperCase());

/** Product name without the brand repeated at the start ("woolworths woolworths fresh onions" -> "Woolworths Fresh Onions") */
function productLabel(o: { brand: string; name: string; size: string }) {
  const name = o.brand && o.name.toLowerCase().startsWith(o.brand.toLowerCase()) ? o.name : `${o.brand ? `${o.brand} ` : ""}${o.name}`;
  return `${titleCase(name.trim())} ${o.size}`.trim();
}

function nzTime(iso: string, lang: Lang) {
  return new Date(iso).toLocaleString(lang === "ja" ? "ja-JP" : "en-NZ", {
    timeZone: "Pacific/Auckland",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Home address lives in localStorage (this browser only)
const homeListeners = new Set<() => void>();
function subscribeHome(cb: () => void) {
  homeListeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    homeListeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}
function getHomeRaw(): string | null {
  try {
    return window.localStorage.getItem(HOME_KEY);
  } catch {
    return null;
  }
}
function writeHome(p: Place) {
  try {
    window.localStorage.setItem(HOME_KEY, JSON.stringify(p));
  } catch {
    /* private mode: keep it for this visit only */
  }
  homeListeners.forEach((f) => f());
}
function parseHome(raw: string | null): Place | null {
  try {
    const p = raw ? (JSON.parse(raw) as Place) : null;
    return p && typeof p.lat === "number" && typeof p.lng === "number" ? p : null;
  } catch {
    return null;
  }
}

export default function FridgeApp() {
  const [lang, setLang] = useState<Lang>("en");
  const [text, setText] = useState("");
  const [pickedMode, setMode] = useState<LocMode | null>(null);
  const [here, setHere] = useState<Place | null>(null);
  const homeRaw = useSyncExternalStore(subscribeHome, getHomeRaw, () => null);
  const [homeThisVisit, setHomeThisVisit] = useState<Place | null>(null);
  const home = useMemo(() => parseHome(homeRaw) ?? homeThisVisit, [homeRaw, homeThisVisit]);
  // a saved home address is used by default
  const mode: LocMode | null = pickedMode ?? (home ? "home" : null);
  const [locStatus, setLocStatus] = useState<"idle" | "locating" | "denied">("idle");
  const [homeInput, setHomeInput] = useState("");
  const [homeEditing, setHomeEditing] = useState(false);
  const [homeStatus, setHomeStatus] = useState<"idle" | "searching" | "notfound">("idle");
  const [selected, setSelected] = useState<RankedRecipe | null>(null);
  const [result, setResult] = useState<CompareResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestNo = useRef(0);

  const parsed = useMemo(() => parseFridgeText(text, aliasIndex), [text]);
  const haveKey = parsed.ids.join(",");
  const have = useMemo(() => (haveKey ? haveKey.split(",") : []), [haveKey]);
  const ranked = useMemo(() => rankRecipes(have, recipes, ingById), [have]);
  const place = mode === "here" ? here : mode === "home" ? home : null;
  const near = useMemo(() => (place ? nearestPerChain(place.lat, place.lng, stores) : []), [place]);
  const tooFar = near.length > 0 && Math.min(...near.map((n) => n.distanceKm)) > COVER_KM;

  function resetResult() {
    requestNo.current++;
    setSelected(null);
    setResult(null);
    setError(null);
    setLoading(false);
  }

  function onText(v: string) {
    const nextKey = parseFridgeText(v, aliasIndex).ids.join(",");
    setText(v);
    if (nextKey !== haveKey) resetResult();
  }

  async function compare(r: RankedRecipe, at: Place | null) {
    const no = ++requestNo.current;
    setResult(null);
    setError(null);
    if (r.missingIds.length === 0 || !at) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/fridge/compare", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ missing: r.missingIds, lat: at.lat, lng: at.lng }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as CompareResult;
      if (no === requestNo.current) setResult(data);
    } catch {
      if (no === requestNo.current) setError(t("error", lang));
    } finally {
      if (no === requestNo.current) setLoading(false);
    }
  }

  function choose(r: RankedRecipe) {
    setSelected(r);
    compare(r, place);
    setTimeout(() => document.getElementById("result")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }

  function applyPlace(next: Place | null) {
    if (selected) compare(selected, next);
  }

  function pickHere() {
    setMode("here");
    if (here) return applyPlace(here);
    if (!("geolocation" in navigator)) {
      setLocStatus("denied");
      return;
    }
    setLocStatus("locating");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude, label: "" };
        setHere(p);
        setLocStatus("idle");
        applyPlace(p);
      },
      () => setLocStatus("denied"),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  }

  function pickHome() {
    setMode("home");
    if (home) applyPlace(home);
    else setHomeEditing(true);
  }

  async function saveHome(e: React.FormEvent) {
    e.preventDefault();
    if (homeInput.trim().length < 3) return;
    setHomeStatus("searching");
    try {
      const res = await fetch(`/api/fridge/geocode?q=${encodeURIComponent(homeInput.trim())}`);
      if (!res.ok) throw new Error(String(res.status));
      const p = (await res.json()) as Place;
      setHomeThisVisit(p);
      writeHome(p);
      setHomeEditing(false);
      setHomeStatus("idle");
      applyPlace(p);
    } catch {
      setHomeStatus("notfound");
    }
  }

  /** "You have" shows what the user typed (e.g. rice when the recipe asks for cooked rice) */
  const haveLabel = (id: string) => {
    if (have.includes(id)) return ingName(id, lang);
    const alt = (ingById[id]?.also ?? []).find((a) => have.includes(a));
    return ingName(alt ?? id, lang);
  };

  const chip = "rounded-full px-3 py-1 text-sm";
  const segBtn = (on: boolean) =>
    `flex-1 px-3 py-2 text-sm transition-colors ${on ? "bg-[var(--color-sage)] text-white" : "bg-[var(--color-cream)] text-[var(--color-text-primary)]"}`;

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-24 pt-6 text-[var(--color-text-primary)]">
      <header className="mb-6 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--color-sage)]">FridgeMate</h1>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">{t("tagline", lang)}</p>
        </div>
        <div className="flex shrink-0 overflow-hidden rounded-full border border-[var(--color-sage)] text-xs">
          {(["en", "ja"] as Lang[]).map((l) => (
            <button
              key={l}
              onClick={() => setLang(l)}
              className={`px-3 py-1 ${lang === l ? "bg-[var(--color-sage)] text-white" : "text-[var(--color-sage)]"}`}
            >
              {l.toUpperCase()}
            </button>
          ))}
        </div>
      </header>

      {/* Step 1 */}
      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <div className="mb-2 flex items-center justify-between gap-2">
          <label htmlFor="fridge-input" className="font-semibold">
            {t("step1", lang)}
          </label>
          <div className="flex gap-3 text-xs">
            <button onClick={() => onText(t("exampleText", lang))} className="text-[var(--color-sage)] underline">
              {t("example", lang)}
            </button>
            {text && (
              <button onClick={() => onText("")} className="text-[var(--color-terracotta)] underline">
                {t("clear", lang)}
              </button>
            )}
          </div>
        </div>
        <textarea
          id="fridge-input"
          data-testid="fridge-input"
          value={text}
          onChange={(e) => onText(e.target.value)}
          rows={2}
          placeholder={t("placeholder", lang)}
          className="w-full resize-y rounded-xl border border-[var(--color-cream-dark)] bg-[var(--color-cream)] p-3 text-base outline-none focus:border-[var(--color-sage)]"
        />
        {(parsed.matches.length > 0 || parsed.unknown.length > 0) && (
          <div className="mt-2 space-y-2" data-testid="recognised">
            {parsed.matches.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-[var(--color-text-secondary)]">{t("found", lang)}:</span>
                {parsed.ids
                  .filter((id) => !ingById[id]?.staple)
                  .map((id) => (
                    <span key={id} className={`${chip} bg-[var(--color-sage)] text-white`}>
                      {ingName(id, lang)}
                    </span>
                  ))}
              </div>
            )}
            {parsed.unknown.length > 0 && (
              <div className="flex flex-wrap items-center gap-2" data-testid="unknown">
                <span className="text-xs text-[var(--color-text-secondary)]">{t("unknown", lang)}:</span>
                {parsed.unknown.map((u) => (
                  <span key={u} className={`${chip} border border-dashed border-[var(--color-cream-dark)] text-[var(--color-text-muted)]`}>
                    {u}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
        <p className="mt-2 text-xs text-[var(--color-text-muted)]">{t("staples", lang)}</p>

        {/* Where to shop from */}
        <div className="mt-4" data-testid="location">
          <p className="mb-2 text-sm font-medium">{t("shopNear", lang)}</p>
          <div className="flex overflow-hidden rounded-xl border border-[var(--color-cream-dark)]" role="group">
            <button onClick={pickHere} className={segBtn(mode === "here")} aria-pressed={mode === "here"}>
              {t("locHere", lang)}
            </button>
            <button onClick={pickHome} className={segBtn(mode === "home")} aria-pressed={mode === "home"}>
              {t("locHome", lang)}
            </button>
          </div>

          {mode === "here" && (
            <p className="mt-2 text-sm text-[var(--color-text-secondary)]">
              {locStatus === "locating" ? t("locating", lang) : locStatus === "denied" && !here ? t("locDenied", lang) : here ? t("hereOk", lang) : ""}
            </p>
          )}

          {mode === "home" && (homeEditing || !home) && (
            <form onSubmit={saveHome} className="mt-2 flex gap-2">
              <input
                value={homeInput}
                onChange={(e) => setHomeInput(e.target.value)}
                placeholder={t("homePlaceholder", lang)}
                autoComplete="street-address"
                className="min-w-0 flex-1 rounded-lg border border-[var(--color-cream-dark)] bg-[var(--color-cream)] px-3 py-2 text-base"
                data-testid="home-input"
              />
              <button type="submit" className="shrink-0 rounded-lg bg-[var(--color-sage)] px-4 py-2 text-sm text-white">
                {t("setHome", lang)}
              </button>
            </form>
          )}
          {mode === "home" && homeStatus === "searching" && <p className="mt-1 text-sm">{t("searching", lang)}</p>}
          {mode === "home" && homeStatus === "notfound" && <p className="mt-1 text-sm text-[var(--color-terracotta)]">{t("homeNotFound", lang)}</p>}
          {mode === "home" && home && !homeEditing && (
            <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-[var(--color-text-secondary)]">
              <span className="min-w-0 break-words">{home.label}</span>
              <button
                onClick={() => {
                  setHomeEditing(true);
                  setHomeInput("");
                }}
                className="text-xs text-[var(--color-sage)] underline"
              >
                {t("change", lang)}
              </button>
            </p>
          )}
          {mode === "home" && (homeEditing || !home) && <p className="mt-1 text-xs text-[var(--color-text-muted)]">{t("savedHere", lang)}</p>}

          {near.length > 0 && (
            <p className="mt-2 text-xs text-[var(--color-text-secondary)]" data-testid="nearest">
              {t("nearest", lang)}: {near.map((n) => `${n.store.name} ${n.distanceKm} km`).join(" · ")}
            </p>
          )}
          {tooFar && (
            <p className="mt-1 text-xs text-[var(--color-terracotta)]">
              {t("far", lang).replace("{km}", String(Math.min(...near.map((n) => n.distanceKm))))}
            </p>
          )}
        </div>
      </section>

      {/* Step 2 */}
      <section className="mt-6">
        <h2 className="mb-3 font-semibold">{t("step2", lang)}</h2>
        {have.length === 0 ? (
          <p className="text-sm text-[var(--color-text-secondary)]">{t("pickSome", lang)}</p>
        ) : ranked.length === 0 ? (
          <p className="text-sm text-[var(--color-text-secondary)]">{t("noRecipe", lang)}</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2" data-testid="recipes">
            {ranked.map((r) => {
              const active = selected?.recipe.id === r.recipe.id;
              return (
                <li key={r.recipe.id}>
                  <button
                    onClick={() => choose(r)}
                    className={`w-full rounded-2xl border bg-white p-4 text-left shadow-sm transition-colors ${
                      active ? "border-[var(--color-sage)] ring-2 ring-[var(--color-sage-muted)]" : "border-transparent hover:border-[var(--color-sage-muted)]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold">{lang === "ja" ? r.recipe.name_ja : r.recipe.name_en}</span>
                      <span className="shrink-0 rounded-full bg-[var(--color-cream)] px-2 py-0.5 text-xs">
                        {r.recipe.time_min} {t("min", lang)}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-[var(--color-text-secondary)]">
                      {t("youHave", lang)}: {r.usedIds.map(haveLabel).join(", ")}
                    </p>
                    {r.missingIds.length === 0 ? (
                      <p className="mt-1 text-xs font-semibold text-[var(--color-sage)]">{t("nothingToBuy", lang)}</p>
                    ) : (
                      <p className="mt-1 text-xs text-[var(--color-terracotta)]">
                        {t("toBuy", lang)} ({r.missingIds.length}): {r.missingIds.map((id) => ingName(id, lang)).join(", ")}
                      </p>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Step 3 */}
      {selected && (
        <section id="result" className="mt-6 scroll-mt-4 rounded-2xl bg-white p-4 shadow-sm" data-testid="result">
          <h2 className="mb-1 font-semibold">{lang === "ja" ? selected.recipe.name_ja : selected.recipe.name_en}</h2>
          {selected.missingIds.length === 0 ? (
            <p className="text-sm font-semibold text-[var(--color-sage)]">{t("noShop", lang)}</p>
          ) : (
            <>
              <h3 className="mb-3 mt-2 text-sm font-semibold text-[var(--color-text-secondary)]">{t("step3", lang)}</h3>
              {!place && <p className="text-sm text-[var(--color-terracotta)]" data-testid="need-location">{t("needLocation", lang)}</p>}
              {loading && <p className="animate-pulse text-sm">{t("checking", lang)}</p>}
              {error && <p className="text-sm text-[var(--color-terracotta)]">{error}</p>}
              {result && place && <StoreResult result={result} lang={lang} />}
            </>
          )}
          <h3 className="mb-2 mt-6 text-sm font-semibold text-[var(--color-text-secondary)]">{t("steps", lang)}</h3>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            {(lang === "ja" ? selected.recipe.steps_ja : selected.recipe.steps_en).map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
          <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--color-text-muted)]">
            {selected.recipe.ingredients.map((ri) => (
              <li key={ri.id}>
                {ingName(ri.id, lang)} {lang === "ja" ? ri.qty_ja : ri.qty_en}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

function mapsLink(store: Store) {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${store.name}, ${store.address}`)}`;
}

function StoreResult({ result, lang }: { result: CompareResult; lang: Lang }) {
  const [best, ...rest] = result.baskets;
  if (!best || best.source === "error") return <p className="text-sm text-[var(--color-text-muted)]">{t("noPrice", lang)}</p>;
  return (
    <div className="space-y-4">
      <div className="min-w-0 rounded-xl border-2 border-[var(--color-sage)] bg-[var(--color-cream)] p-4" data-testid="best-store">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-sage)]">{t("best", lang)}</p>
        <p className="mt-1 text-lg font-bold">
          {best.store.name} <span className="text-sm font-normal text-[var(--color-text-secondary)]">· {best.distanceKm} {t("kmAway", lang)}</span>
        </p>
        {storeMissing(best, result).length === 0 ? (
          <p className="mt-1 text-2xl font-bold text-[var(--color-sage)]">
            {money(best.total)}
            {result.notFoundAnywhere.length === 0 && (
              <span className="ml-2 text-sm font-normal text-[var(--color-text-secondary)]">{t("allItems", lang)}</span>
            )}
          </p>
        ) : (
          <TotalLine basket={best} result={result} lang={lang} />
        )}
        {result.savingVsSecond !== null && result.savingVsSecond > 0 && (
          <p className="mt-1 text-sm font-semibold text-[var(--color-terracotta)]">
            {money(result.savingVsSecond)} {t("cheaperBy", lang)}
          </p>
        )}
        <a
          href={mapsLink(best.store)}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-block text-sm text-[var(--color-sage)] underline"
          data-testid="maps-link"
        >
          {t("directions", lang)}
        </a>
        <BasketItems basket={best} lang={lang} />
      </div>
      {result.notFoundAnywhere.length > 0 && (
        <p className="text-sm text-[var(--color-terracotta)]">
          {t("notFoundAnywhere", lang)}: {result.notFoundAnywhere.map((id) => ingName(id, lang)).join(", ")}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {rest.map((b) => (
          <div key={b.store.id} className="min-w-0 rounded-xl border border-[var(--color-cream-dark)] p-3">
            <p className="font-semibold">
              {b.store.name} <span className="text-xs font-normal text-[var(--color-text-secondary)]">· {b.distanceKm} {t("kmAway", lang)}</span>
            </p>
            {b.source === "error" ? (
              <p className="text-sm text-[var(--color-text-muted)]">{t("noPrice", lang)}</p>
            ) : (
              <>
                <TotalLine basket={b} result={result} lang={lang} />
                <BasketItems basket={b} lang={lang} />
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Items this store is missing that some other store has */
function storeMissing(b: StoreBasket, result: CompareResult) {
  return b.missingIds.filter((id) => !result.notFoundAnywhere.includes(id));
}

/**
 * Total for one store. A store that cannot supply everything does not get a big total
 * (it would look cheaper than it is); it shows what is missing and the comparable amount.
 */
function TotalLine({ basket: b, result, lang }: { basket: StoreBasket; result: CompareResult; lang: Lang }) {
  const missing = storeMissing(b, result);
  if (missing.length === 0) return <p className="text-lg font-bold">{money(b.total)}</p>;
  const want = b.items.length - result.notFoundAnywhere.length;
  return (
    <div className="mt-1" data-testid="incomplete-total">
      <p className="text-sm font-semibold text-[var(--color-terracotta)]">
        {t("cantAll", lang)} ({missing.length} {t("missingShort", lang)})
      </p>
      <p className="text-xs text-[var(--color-text-secondary)]">
        {t("partTotal", lang).replace("{x}", String(want - missing.length)).replace("{y}", String(want))} {money(b.total)}
      </p>
      {b.withOtherStores !== undefined && (
        <p className="text-sm">
          {t("withOther", lang)} <span className="font-bold">{money(b.withOtherStores)}</span>
        </p>
      )}
    </div>
  );
}

function BasketItems({ basket, lang }: { basket: StoreBasket; lang: Lang }) {
  const isWw = basket.store.chain === "woolworths";
  return (
    <>
      <ul className="mt-2 space-y-1 text-sm">
        {basket.items
          .filter((i) => i.offer)
          .map((i) => (
            <li key={i.ingredientId} className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 flex-1">
                <span className="font-medium">{ingName(i.ingredientId, lang)}</span>
                <span className="block truncate text-xs text-[var(--color-text-secondary)]">
                  {productLabel(i.offer!)}
                  {i.offer!.byWeight && i.offer!.price > 0
                    ? ` (${t("perKg", lang)} ${Math.round((i.lineTotal / i.offer!.price) * 1000)}g)`
                    : ""}
                </span>
              </span>
              <span className="shrink-0 tabular-nums">
                {i.offer!.onSale && <span className="mr-1 rounded bg-[var(--color-gold)] px-1 text-[10px] text-white">{t("sale", lang)}</span>}
                {money(i.lineTotal)}
              </span>
            </li>
          ))}
      </ul>
      {basket.missingIds.length > 0 && (
        <p className="mt-2 text-xs text-[var(--color-terracotta)]">
          {t("missingAt", lang)}: {basket.missingIds.map((id) => ingName(id, lang)).join(", ")}
        </p>
      )}
      <p className="mt-2 text-[10px] text-[var(--color-text-muted)]">
        {basket.source === "live"
          ? t(isWw ? "wwOnline" : "livePrice", lang)
          : basket.source === "snapshot"
            ? `${t("snapshot", lang)} ${basket.snapshotAt ? nzTime(basket.snapshotAt, lang) : ""}`
            : t("noPrice", lang)}
      </p>
    </>
  );
}
