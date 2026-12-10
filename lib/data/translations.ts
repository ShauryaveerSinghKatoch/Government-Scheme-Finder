import bn from "@/data/translations/bn.json";
import gu from "@/data/translations/gu.json";
import kn from "@/data/translations/kn.json";
import ml from "@/data/translations/ml.json";
import mr from "@/data/translations/mr.json";
import pa from "@/data/translations/pa.json";
import ta from "@/data/translations/ta.json";
import te from "@/data/translations/te.json";

/**
 * Scheme text in the languages other than English and Hindi, one file per language in `data/translations/`.
 * Each file maps the English text in `data/schemes.json` to its translation, so a text that occurs in several
 * schemes (such as "Aadhaar card") is translated once. Change the English and the translation must follow:
 * `tests/data.test.ts` reports any text that has no translation, or whose numbers differ from the English.
 */
export const SCHEME_TRANSLATIONS = { bn, mr, ta, te, gu, kn, ml, pa } as const satisfies Record<
  string,
  Record<string, string>
>;
export type TranslatedLanguage = keyof typeof SCHEME_TRANSLATIONS;
export const TRANSLATED_LANGUAGES = Object.keys(SCHEME_TRANSLATIONS) as TranslatedLanguage[];

const isLocalized = (value: object): value is { en: string; hi: string } =>
  typeof (value as { en?: unknown }).en === "string" && typeof (value as { hi?: unknown }).hi === "string";

/** Copies the translations into every `{ en, hi }` text of the raw scheme records. */
export function withTranslations(raw: unknown): unknown {
  if (Array.isArray(raw)) return raw.map(withTranslations);
  if (raw === null || typeof raw !== "object") return raw;
  if (isLocalized(raw)) {
    const extra = Object.fromEntries(
      TRANSLATED_LANGUAGES.flatMap((code) => {
        const text = (SCHEME_TRANSLATIONS[code] as Record<string, string>)[raw.en];
        return text ? [[code, text]] : [];
      }),
    );
    return { ...raw, ...extra };
  }
  return Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, withTranslations(value)]));
}
