import type { Language } from "@/lib/i18n/languages";
import type { VoiceConfig } from "@/lib/server/env";
import { browserTts } from "./browser";
import { openaiTts } from "./openai";
import type { TTSProvider } from "./types";

export type { TtsHandlers, TtsPlayback, TTSProvider } from "./types";

/** Usable providers in order of preference: the configured default first. */
export async function ttsProviders(config: VoiceConfig, language: Language): Promise<TTSProvider[]> {
  const all: TTSProvider[] = config.openaiTts ? [browserTts, openaiTts] : [browserTts];
  const supported = await Promise.all(all.map((provider) => provider.isSupported(language)));
  return all
    .filter((_, i) => supported[i])
    .sort((a, b) => Number(b.id === config.ttsProvider) - Number(a.id === config.ttsProvider));
}
