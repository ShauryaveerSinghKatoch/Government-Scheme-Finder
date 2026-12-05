import { LANGUAGES, type Language } from "@/lib/i18n/languages";
import type { STTProvider, SttHandlers, SttSession } from "./types";

/** The parts of the Web Speech API we use; TypeScript's DOM library does not include it. */
interface RecognitionEvent extends Event {
  readonly results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}
interface Recognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: Event & { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionConstructor = new () => Recognition;

function recognitionConstructor(): RecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, RecognitionConstructor | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** How long a pause ends the message. Generous, because people think while they speak. */
const SILENCE_MS = 3_500;
const MAX_LISTEN_MS = 60_000;

/** Languages this browser has refused, remembered until the page is reloaded. */
const unsupported = new Set<Language>();

/** Android Chrome repeats earlier text in each new final result; keep only what is new. */
export function joinResults(parts: readonly string[]): string {
  let text = "";
  for (const raw of parts) {
    const part = raw.trim();
    if (!part) continue;
    if (part.toLowerCase().startsWith(text.toLowerCase())) text = part;
    else if (!text.toLowerCase().endsWith(part.toLowerCase())) text = `${text} ${part}`;
  }
  return text.trim();
}

export const browserStt: STTProvider = {
  id: "browser",

  isSupported(language) {
    return recognitionConstructor() !== null && !unsupported.has(language);
  },

  start(language: Language, handlers: SttHandlers): SttSession {
    const Ctor = recognitionConstructor();
    if (!Ctor) {
      queueMicrotask(() => handlers.onError("INTERNAL", true));
      return { stop() {}, cancel() {} };
    }
    const recognition = new Ctor();
    recognition.lang = LANGUAGES[language].speech;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    let text = "";
    let done = false;
    let silence: ReturnType<typeof setTimeout> | undefined;
    const limit = setTimeout(() => recognition.stop(), MAX_LISTEN_MS);
    const finish = (): boolean => {
      if (done) return false;
      done = true;
      clearTimeout(silence);
      clearTimeout(limit);
      return true;
    };

    recognition.onresult = (event) => {
      if (done) return;
      text = joinResults(Array.from(event.results, (r) => r[0]?.transcript ?? ""));
      handlers.onPartial(text);
      clearTimeout(silence);
      silence = setTimeout(() => recognition.stop(), SILENCE_MS);
    };
    recognition.onerror = ({ error }) => {
      // "no-speech" and "aborted" are followed by onend, which reports an empty result.
      if (error === "no-speech" || error === "aborted" || !finish()) return;
      recognition.abort();
      switch (error) {
        case "not-allowed":
          return handlers.onError("MIC_DENIED", false);
        case "audio-capture":
          return handlers.onError("MIC_MISSING", false);
        case "language-not-supported":
          unsupported.add(language);
          return handlers.onError("INTERNAL", true);
        case "service-not-allowed":
          (Object.keys(LANGUAGES) as Language[]).forEach((l) => unsupported.add(l));
          return handlers.onError("INTERNAL", true);
        case "network":
          return handlers.onError("NETWORK", true);
        default:
          return handlers.onError("INTERNAL", true);
      }
    };
    recognition.onend = () => {
      if (!finish()) return;
      if (text) handlers.onResult(text);
      else handlers.onError("AUDIO_EMPTY", false);
    };

    try {
      recognition.start();
    } catch {
      if (finish()) queueMicrotask(() => handlers.onError("INTERNAL", true));
    }
    return {
      stop: () => recognition.stop(),
      cancel: () => {
        if (finish()) recognition.abort();
      },
    };
  },
};
