import { buildAliasIndex, parseFridgeText } from "@/app/lib/fridge/parse";
import type { Ingredient } from "@/app/lib/fridge/types";
import ingredientsJson from "@/data/fridge/ingredients.json";
import aliasesJson from "@/data/fridge/aliases.json";

const index = buildAliasIndex(ingredientsJson as Ingredient[], aliasesJson as Record<string, string | string[]>);
const parse = (s: string) => parseFridgeText(s, index);

describe("parseFridgeText", () => {
  test("English list with 'and' and filler words", () => {
    const r = parse("2 eggs, an onion and some leftover chicken");
    expect(r.ids).toEqual(["eggs", "onion", "chicken-thigh", "chicken-breast"]);
    expect(r.unknown).toEqual([]);
  });

  test("Japanese with 、 and katakana / hiragana variants", () => {
    const r = parse("卵、タマネギ、鶏肉、ごはん");
    expect(r.ids).toEqual(["eggs", "onion", "chicken-thigh", "chicken-breast", "cooked-rice"]);
    expect(r.unknown).toEqual([]);
  });

  test("Japanese joined with と is still split by known words", () => {
    expect(parse("トマトとキャベツ").ids).toEqual(["tomato", "cabbage"]);
  });

  test("the longer name wins: chicken thighs is not also chicken breast, トマト缶 is not fresh tomato", () => {
    expect(parse("chicken thighs").ids).toEqual(["chicken-thigh"]);
    expect(parse("トマト缶").ids).toEqual(["canned-tomatoes"]);
    expect(parse("spring onion").ids).toEqual(["spring-onion"]);
  });

  test("whole words only: eggplant is not eggs and is reported as unknown", () => {
    const r = parse("eggplant, milk");
    expect(r.ids).toEqual(["milk"]);
    expect(r.unknown).toEqual(["eggplant"]);
  });

  test("unknown items are listed so the user knows", () => {
    const r = parse("dragon fruit, butter");
    expect(r.ids).toEqual(["butter"]);
    expect(r.unknown).toEqual(["dragon fruit"]);
  });

  test("full-width and upper case input", () => {
    expect(parse("ＥＧＧＳ，ＭＩＬＫ").ids).toEqual(["eggs", "milk"]);
  });

  test("empty input", () => {
    expect(parse("   ")).toEqual({ ids: [], matches: [], unknown: [] });
  });
});
