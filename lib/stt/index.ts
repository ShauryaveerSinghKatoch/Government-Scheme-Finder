import type { Language } from "@/lib/i18n/languages";
import type { VoiceConfig } from "@/lib/server/env";
import { browserStt } from "./browser";
import { openaiStt } from "./openai";
import type { STTProvider } from "./types";

export type { SttErrorCode, SttHandlers, SttSession, STTProvider } from "./types";

/** Usable providers in order of preference: the configured default first. */
export function sttProviders(config: VoiceConfig, language: Language): STTProvider[] {
  const available: STTProvider[] = config.openaiStt ? [browserStt, openaiStt] : [browserStt];
  return available
    .filter((provider) => provider.isSupported(language))
    .sort((a, b) => Number(b.id === config.sttProvider) - Number(a.id === config.sttProvider));
}
