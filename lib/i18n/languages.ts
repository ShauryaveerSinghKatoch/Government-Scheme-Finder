export const LANGUAGES = {
  hi: { native: "हिन्दी", english: "Hindi", speech: "hi-IN" },
  en: { native: "English", english: "Indian English", speech: "en-IN" },
  bn: { native: "বাংলা", english: "Bengali", speech: "bn-IN" },
  mr: { native: "मराठी", english: "Marathi", speech: "mr-IN" },
  ta: { native: "தமிழ்", english: "Tamil", speech: "ta-IN" },
  te: { native: "తెలుగు", english: "Telugu", speech: "te-IN" },
  gu: { native: "ગુજરાતી", english: "Gujarati", speech: "gu-IN" },
  kn: { native: "ಕನ್ನಡ", english: "Kannada", speech: "kn-IN" },
  ml: { native: "മലയാളം", english: "Malayalam", speech: "ml-IN" },
  pa: { native: "ਪੰਜਾਬੀ", english: "Punjabi", speech: "pa-IN" },
} as const;

export type Language = keyof typeof LANGUAGES;
export const LANGUAGE_CODES = Object.keys(LANGUAGES) as [Language, ...Language[]];
export const DEFAULT_LANGUAGE: Language = "hi";

export function isLanguage(value: unknown): value is Language {
  return typeof value === "string" && Object.hasOwn(LANGUAGES, value);
}
