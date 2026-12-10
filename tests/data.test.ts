import { describe, expect, it } from "vitest";
import raw from "@/data/schemes.json";
import { JsonSchemeRepository } from "@/lib/data/scheme-repository";
import { SCHEME_TRANSLATIONS, TRANSLATED_LANGUAGES } from "@/lib/data/translations";
import { localize } from "@/lib/i18n/describe";
import { getDictionary, isFullyTranslated } from "@/lib/i18n/dictionary";
import { LANGUAGE_CODES } from "@/lib/i18n/languages";

describe("scheme data", () => {
  it("passes schema validation with unique ids", async () => {
    const schemes = await new JsonSchemeRepository().list();
    expect(schemes).toHaveLength(raw.length);
    expect(new Set(schemes.map((s) => s.id)).size).toBe(raw.length);
  });

  it("marks every rule for verification and links only to https", async () => {
    for (const scheme of await new JsonSchemeRepository().list()) {
      expect(scheme.eligibility.length, scheme.id).toBeGreaterThan(0);
      for (const rule of scheme.eligibility) {
        expect(rule.needsVerification, scheme.id).toBe(true);
        expect(rule.comment, scheme.id).not.toBe("");
      }
      if (scheme.applicationUrl) expect(new URL(scheme.applicationUrl).protocol, scheme.id).toBe("https:");
      // An empty link or an unchecked record must say what is left to do.
      if (!scheme.applicationUrl || !scheme.lastVerified) expect(scheme.todo, scheme.id).toBeTruthy();
    }
  });
});

describe("scheme translations", () => {
  type Text = { en: string; hi: string };
  const isText = (v: unknown): v is Text => typeof v === "object" && v !== null && "en" in v && "hi" in v;
  const texts = (value: unknown): Text[] =>
    isText(value) ? [value] : typeof value === "object" && value !== null ? Object.values(value).flatMap(texts) : [];
  const english = new Set(texts(raw).map((t) => t.en));
  /** Amounts, ages and percentages, so a translation cannot quietly change a number. */
  const numbers = (text: string) => (text.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/,/g, "")).sort();

  it.each(TRANSLATED_LANGUAGES)("translates every scheme text and keeps its numbers (%s)", (code) => {
    const table: Record<string, string> = SCHEME_TRANSLATIONS[code];
    expect([...english].filter((en) => !table[en]?.trim())).toEqual([]);
    expect(Object.keys(table).filter((en) => !english.has(en))).toEqual([]); // stale entries
    for (const [en, text] of Object.entries(table)) expect(numbers(text), en).toEqual(numbers(en));
  });

  it("shows schemes in the chosen language", async () => {
    const [kisan] = await new JsonSchemeRepository().getByIds(["pm-kisan"]);
    expect(localize(kisan!.name, "ta")).toBe(SCHEME_TRANSLATIONS.ta["PM-KISAN Samman Nidhi"]);
    expect(localize(kisan!.documents[0]!, "bn")).toBe("আধার কার্ড");
    expect(localize(kisan!.name, "en")).toBe("PM-KISAN Samman Nidhi");
  });
});

describe("dictionaries", () => {
  type Tree = { [key: string]: string | string[] | Tree };
  const leaves = (tree: Tree, path = ""): [string, string][] =>
    Object.entries(tree).flatMap(([key, value]) => {
      const at = path ? `${path}.${key}` : key;
      if (typeof value === "string") return [[at, value]];
      if (Array.isArray(value)) return value.map((v, i): [string, string] => [`${at}.${i}`, v]);
      return leaves(value, at);
    });
  const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  const english = new Map(leaves(getDictionary("en") as unknown as Tree));

  it("is complete for every language", () => {
    expect(LANGUAGE_CODES.filter((code) => !isFullyTranslated(code))).toEqual([]);
  });

  it.each(LANGUAGE_CODES)("keeps the English placeholders and translates the text (%s)", (code) => {
    const own = leaves(getDictionary(code) as unknown as Tree);
    expect(own.length).toBe(english.size);
    for (const [path, text] of own) {
      expect(placeholders(text), `${code} ${path}`).toEqual(placeholders(english.get(path)!));
      expect(text.trim(), `${code} ${path}`).not.toBe("");
    }
    if (code !== "en") {
      // Translated, not copied: most texts differ from English (codes such as "SC" may stay the same).
      const words = (text: string) => /[a-z]{4}/i.test(text.replace(/\{\w+\}/g, ""));
      const same = own.filter(([path, text]) => text === english.get(path) && words(text));
      expect(same.map(([path]) => path), code).toEqual([]);
    }
  });
});
