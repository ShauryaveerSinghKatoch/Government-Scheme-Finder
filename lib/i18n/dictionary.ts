import type { Language } from "./languages";
import { bn } from "./locales/bn";
import { en, type Dictionary } from "./locales/en";
import { gu } from "./locales/gu";
import { hi } from "./locales/hi";
import { kn } from "./locales/kn";
import { ml } from "./locales/ml";
import { mr } from "./locales/mr";
import { pa } from "./locales/pa";
import { ta } from "./locales/ta";
import { te } from "./locales/te";

export type { Dictionary, ErrorCode } from "./locales/en";

type DeepPartial<T> = T extends string | readonly unknown[] ? T : { [K in keyof T]?: DeepPartial<T[K]> };
export type PartialDictionary = DeepPartial<Dictionary>;

const LOCALES: Record<Language, PartialDictionary> = { hi, en, bn, mr, ta, te, gu, kn, ml, pa };

type Tree = { [key: string]: string | string[] | Tree };

function withFallback(base: Tree, override: Tree | undefined): Tree {
  if (!override) return base;
  return Object.fromEntries(
    Object.entries(base).map(([key, value]) => {
      const own = override[key];
      if (own === undefined) return [key, value];
      return typeof value === "string" || Array.isArray(value) ? [key, own] : [key, withFallback(value, own as Tree)];
    }),
  );
}

const hasEveryKey = (base: Tree, own: Tree | undefined): boolean =>
  Object.entries(base).every(([key, value]) => {
    const mine = own?.[key];
    if (mine === undefined) return false;
    return typeof value === "string" || Array.isArray(value) || hasEveryKey(value, mine as Tree);
  });

const cache = new Map<Language, Dictionary>();

/** The dictionary for a language, with English filling any gaps. */
export function getDictionary(language: Language): Dictionary {
  let dict = cache.get(language);
  if (!dict) {
    dict = withFallback(en as unknown as Tree, LOCALES[language] as Tree) as unknown as Dictionary;
    cache.set(language, dict);
  }
  return dict;
}

export function isFullyTranslated(language: Language): boolean {
  return hasEveryKey(en as unknown as Tree, LOCALES[language] as Tree);
}

/** Language of the text that `getDictionary` templates are written in. */
export function templateLanguage(language: Language): Language {
  return isFullyTranslated(language) ? language : "en";
}

/** Fills `{placeholders}`. */
export function fmt(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => String(values[key] ?? whole));
}
