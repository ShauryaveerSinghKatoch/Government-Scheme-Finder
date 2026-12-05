import type { Language } from "@/lib/i18n/languages";

export interface TtsHandlers {
  onEnd(): void;
  onError(): void;
}

export interface TtsPlayback {
  /** Stops the sound; no handler is called afterwards. */
  stop(): void;
}

export interface TTSProvider {
  readonly id: "browser" | "openai";
  /** Async because browsers load their voice list late. */
  isSupported(language: Language): Promise<boolean>;
  speak(text: string, language: Language, handlers: TtsHandlers): TtsPlayback;
}
