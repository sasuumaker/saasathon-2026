// Pure functions: read free text ("eggs, onion and some chicken" / "卵、玉ねぎ、鶏肉") into ingredient ids.
import type { Ingredient } from "./types";

export type AliasEntry = { alias: string; ids: string[]; ascii: boolean };
export type ParsedMatch = { text: string; ids: string[] };
export type ParseResult = { ids: string[]; matches: ParsedMatch[]; unknown: string[] };

/** Lowercase and turn katakana into hiragana (both keep the string length) */
function fold(s: string): string {
  return s.toLowerCase().replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

const stripParens = (s: string) => s.replace(/[（(].*?[)）]/g, "").trim();

/** Build the alias list from ingredient names plus hand-written aliases (alias -> id or ids) */
export function buildAliasIndex(ingredients: Ingredient[], extra: Record<string, string | string[]>): AliasEntry[] {
  const map = new Map<string, Set<string>>();
  const add = (alias: string, ids: string[]) => {
    const key = fold(alias.normalize("NFKC")).trim();
    if (!key) return;
    const set = map.get(key) ?? new Set<string>();
    ids.forEach((id) => set.add(id));
    map.set(key, set);
  };
  for (const ing of ingredients) {
    add(stripParens(ing.name_en), [ing.id]);
    add(stripParens(ing.name_ja), [ing.id]);
    add(ing.id.replace(/-/g, " "), [ing.id]);
  }
  for (const [alias, ids] of Object.entries(extra)) add(alias, Array.isArray(ids) ? ids : [ids]);
  return [...map.entries()]
    .map(([alias, ids]) => ({ alias, ids: [...ids], ascii: /^[\x20-\x7e]+$/.test(alias) }))
    .sort((a, b) => b.alias.length - a.alias.length);
}

const SEPARATORS = /[,，、。・\/;；\n\r\t]+|\s+and\s+|\s+&\s+/;
const STOP_WORDS = new Set([
  "a", "an", "the", "some", "and", "of", "few", "half", "leftover", "leftovers", "bit", "little", "lots", "lot",
  "have", "i", "got", "in", "my", "fridge", "pack", "packs", "bag", "can", "cans", "tin", "tins", "bunch", "x",
  "と", "や", "が", "も", "の", "を", "に", "は", "ある", "あります", "少し", "すこし", "ちょっと", "残り", "のこり", "半分", "個", "本", "枚", "パック", "袋", "缶",
]);

function cleanUnknown(segment: string): string {
  const words = segment
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ""))
    .filter((w) => w && !STOP_WORDS.has(fold(w)) && /\p{L}/u.test(w));
  const joined = words.join(" ");
  // a lone hiragana particle or a single letter is not an ingredient
  if (joined.length < 2 || /^[ぁ-ゖー]{1,2}$/.test(joined)) return "";
  return joined;
}

/**
 * Find every known ingredient in the text. Longer aliases win ("chicken thigh" before "chicken",
 * "トマト缶" before "トマト"). English aliases match whole words (plural s/es allowed); Japanese aliases
 * match anywhere. Words left over are returned as unknown so the user can see what was not understood.
 */
export function parseFridgeText(text: string, index: AliasEntry[]): ParseResult {
  const base = text.normalize("NFKC");
  const folded = fold(base);
  const mask = Array.from({ length: base.length }, () => false);
  const found: { start: number; text: string; ids: string[] }[] = [];

  for (const entry of index) {
    const escaped = entry.alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
    const re = entry.ascii
      ? new RegExp(`(^|[^a-z0-9])(${escaped}(?:s|es)?)(?=[^a-z0-9]|$)`, "g")
      : new RegExp(`()(${escaped})`, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(folded)) !== null) {
      const start = m.index + m[1].length;
      const end = start + m[2].length;
      if (mask.slice(start, end).some(Boolean)) continue;
      for (let i = start; i < end; i++) mask[i] = true;
      found.push({ start, text: base.slice(start, end), ids: entry.ids });
    }
  }

  found.sort((a, b) => a.start - b.start);
  const ids: string[] = [];
  for (const f of found) for (const id of f.ids) if (!ids.includes(id)) ids.push(id);

  const leftover = [...base].map((c, i) => (mask[i] ? "\n" : c)).join("");
  const unknown = leftover
    .split(SEPARATORS)
    .map((s) => cleanUnknown(s.trim()))
    .filter((s) => s.length > 0);

  return { ids, matches: found.map(({ text: t, ids: i }) => ({ text: t, ids: i })), unknown: [...new Set(unknown)] };
}
