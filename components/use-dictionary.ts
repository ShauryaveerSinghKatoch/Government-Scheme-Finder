"use client";

import { getDictionary, type Dictionary } from "@/lib/i18n/dictionary";
import type { Language } from "@/lib/i18n/languages";
import { useApp } from "@/lib/store";

export function useDictionary(): { dict: Dictionary; language: Language } {
  const language = useApp((s) => s.language);
  return { dict: getDictionary(language), language };
}
