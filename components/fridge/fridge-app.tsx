"use client";

import { useMemo, useState } from "react";
import ingredientsJson from "@/data/fridge/ingredients.json";
import recipesJson from "@/data/fridge/recipes.json";
import districtsJson from "@/data/fridge/districts.json";
import type { CompareResult, District, Ingredient, Recipe, StoreBasket } from "@/app/lib/fridge/types";
import { rankRecipes, type RankedRecipe } from "@/app/lib/fridge/rank";

type Lang = "en" | "ja";

const ingredients = ingredientsJson as Ingredient[];
const recipes = recipesJson as Recipe[];
const districts = districtsJson as District[];
const ingById: Record<string, Ingredient> = Object.fromEntries(ingredients.map((i) => [i.id, i]));

const CATEGORY_ORDER = ["dairy-egg", "meat", "seafood", "vegetable", "fruit", "grain-bread", "pantry", "seasoning"];

const TEXT = {
  tagline: {
    en: "Pick what's in your fridge. Get easy recipes. Buy the rest at ONE store — the cheapest near you.",
    ja: "冷蔵庫にある物を選ぶだけ。手軽な料理と、足りない物が一番安くそろう近くのスーパー1店が分かります。",
  },
  step1: { en: "1. What's in your fridge?", ja: "1. 冷蔵庫にある物を選ぶ" },
  selected: { en: "selected", ja: "品を選択中" },
  clear: { en: "Clear", ja: "選択を外す" },
  area: { en: "Your area (Christchurch)", ja: "住んでいる地区（クライストチャーチ）" },
  step2: { en: "2. Recipes you can make in 30 min", ja: "2. 30分以内で作れる料理" },
  pickSome: { en: "Select a few ingredients to see recipes.", ja: "材料を選ぶと、料理の候補が出ます。" },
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
  missingAt: { en: "Not at this store", ja: "この店に無い物" },
  notFoundAnywhere: { en: "Not found at any nearby store", ja: "近くの3店のどこにも無い物" },
  total: { en: "Total", ja: "合計" },
  kmAway: { en: "km away", ja: "km" },
  livePrice: { en: "Live price", ja: "今の値段" },
  snapshot: { en: "Saved price from", ja: "保存した値段" },
  noPrice: { en: "Prices unavailable right now", ja: "今は値段を取れません" },
  perKg: { en: "per-kg item, counted as 500g", ja: "量り売り。500g分で計算" },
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

export default function FridgeApp() {
  const [lang, setLang] = useState<Lang>("en");
  const [have, setHave] = useState<string[]>([]);
  const [districtId, setDistrictId] = useState("riccarton");
  const [selected, setSelected] = useState<RankedRecipe | null>(null);
  const [result, setResult] = useState<(CompareResult & { elapsedMs?: number }) | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fridgeItems = useMemo(
    () =>
      ingredients
        .filter((i) => i.fridge && !i.staple)
        .sort((a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category)),
    []
  );
  const ranked = useMemo(() => rankRecipes(have, recipes, ingById), [have]);

  function toggle(id: string) {
    setHave((h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id]));
    setSelected(null);
    setResult(null);
  }

  async function choose(r: RankedRecipe, district = districtId) {
    setSelected(r);
    setResult(null);
    setError(null);
    if (r.missingIds.length === 0) return;
    setLoading(true);
    try {
      const res = await fetch("/api/fridge/compare", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ missing: r.missingIds, district }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setResult(await res.json());
    } catch {
      setError(t("error", lang));
    } finally {
      setLoading(false);
    }
    setTimeout(() => document.getElementById("result")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }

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
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="font-semibold">{t("step1", lang)}</h2>
          {have.length > 0 && (
            <button onClick={() => { setHave([]); setSelected(null); setResult(null); }} className="text-xs text-[var(--color-terracotta)] underline">
              {t("clear", lang)} ({have.length} {t("selected", lang)})
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2" data-testid="fridge-items">
          {fridgeItems.map((i) => {
            const on = have.includes(i.id);
            return (
              <button
                key={i.id}
                onClick={() => toggle(i.id)}
                aria-pressed={on}
                className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
                  on
                    ? "border-[var(--color-sage)] bg-[var(--color-sage)] text-white"
                    : "border-[var(--color-cream-dark)] bg-[var(--color-cream)] hover:border-[var(--color-sage-muted)]"
                }`}
              >
                {lang === "ja" ? i.name_ja : i.name_en}
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-[var(--color-text-muted)]">{t("staples", lang)}</p>
        <label className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">{t("area", lang)}</span>
          <select
            value={districtId}
            onChange={(e) => {
              setDistrictId(e.target.value);
              if (selected) choose(selected, e.target.value);
            }}
            className="rounded-lg border border-[var(--color-cream-dark)] bg-[var(--color-cream)] px-2 py-1"
          >
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {lang === "ja" ? d.name_ja : d.name_en}
              </option>
            ))}
          </select>
        </label>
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
                      {t("youHave", lang)}: {r.usedIds.map((id) => ingName(id, lang)).join(", ")}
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
              {loading && <p className="animate-pulse text-sm">{t("checking", lang)}</p>}
              {error && <p className="text-sm text-[var(--color-terracotta)]">{error}</p>}
              {result && <StoreResult result={result} lang={lang} />}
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

function StoreResult({ result, lang }: { result: CompareResult; lang: Lang }) {
  const [best, ...rest] = result.baskets;
  if (!best) return null;
  return (
    <div className="space-y-4">
      <div className="min-w-0 rounded-xl border-2 border-[var(--color-sage)] bg-[var(--color-cream)] p-4" data-testid="best-store">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-sage)]">{t("best", lang)}</p>
        <p className="mt-1 text-lg font-bold">
          {best.store.name} <span className="text-sm font-normal text-[var(--color-text-secondary)]">· {best.distanceKm} {t("kmAway", lang)}</span>
        </p>
        <p className="mt-1 text-2xl font-bold text-[var(--color-sage)]">
          {money(best.total)}
          {best.missingIds.length === 0 && result.notFoundAnywhere.length === 0 && (
            <span className="ml-2 text-sm font-normal text-[var(--color-text-secondary)]">{t("allItems", lang)}</span>
          )}
        </p>
        {result.savingVsSecond !== null && result.savingVsSecond > 0 && (
          <p className="mt-1 text-sm font-semibold text-[var(--color-terracotta)]">
            {money(result.savingVsSecond)} {t("cheaperBy", lang)}
          </p>
        )}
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
                <p className="text-lg font-bold">{money(b.total)}</p>
                <BasketItems basket={b} lang={lang} />
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function BasketItems({ basket, lang }: { basket: StoreBasket; lang: Lang }) {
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
                  {i.offer!.brand ? `${i.offer!.brand} ` : ""}
                  {i.offer!.name} {i.offer!.size}
                  {i.offer!.byWeight ? ` (${t("perKg", lang)})` : ""}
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
          ? t("livePrice", lang)
          : basket.source === "snapshot"
            ? `${t("snapshot", lang)} ${basket.snapshotAt?.slice(0, 16).replace("T", " ")}`
            : t("noPrice", lang)}
      </p>
    </>
  );
}
