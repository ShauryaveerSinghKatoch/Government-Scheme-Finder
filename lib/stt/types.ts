import type { ErrorCode } from "@/lib/i18n/dictionary";
import type { Language } from "@/lib/i18n/languages";

export type SttErrorCode = Extract<
  ErrorCode,
  | "MIC_DENIED" | "MIC_MISSING" | "AUDIO_EMPTY" | "AUDIO_TOO_LARGE" | "AUDIO_UNSUPPORTED" | "NETWORK"
  | "RATE_LIMITED" | "SERVICE_BUSY" | "NOT_CONFIGURED" | "INTERNAL"
>;

export interface SttHandlers {
  /** Text so far. Only providers with live results call this. */
  onPartial(text: string): void;
  /** Listening has ended and the audio is being turned into text. */
  onProcessing(): void;
  onResult(text: string): void;
  /** `useFallback` means another provider may succeed where this one cannot. */
  onError(code: SttErrorCode, useFallback: boolean): void;
}

export interface SttSession {
  /** Finish listening and deliver what was heard. */
  stop(): void;
  /** Discard everything; no handler is called afterwards. */
  cancel(): void;
}

export interface STTProvider {
  readonly id: "browser" | "openai";
  isSupported(language: Language): boolean;
  start(language: Language, handlers: SttHandlers): SttSession;
}
