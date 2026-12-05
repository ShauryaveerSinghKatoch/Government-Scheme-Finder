import { LANGUAGES, type Language } from "@/lib/i18n/languages";
import { splitForSpeech } from "./chunks";
import type { TTSProvider } from "./types";

/** Chrome silently stops utterances after about 15 seconds, so long text is spoken in pieces. */
const MAX_UTTERANCE_CHARS = 160;
const VOICE_LOAD_TIMEOUT_MS = 1_500;

function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  const synth = window.speechSynthesis;
  const ready = synth.getVoices();
  if (ready.length > 0) return Promise.resolve(ready);
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      synth.removeEventListener("voiceschanged", finish);
      resolve(synth.getVoices());
    };
    const timer = setTimeout(finish, VOICE_LOAD_TIMEOUT_MS);
    synth.addEventListener("voiceschanged", finish);
  });
}

function findVoice(voices: SpeechSynthesisVoice[], language: Language): SpeechSynthesisVoice | undefined {
  // Android reports "hi_IN", other platforms "hi-IN".
  const tag = (v: SpeechSynthesisVoice) => v.lang.replace("_", "-").toLowerCase();
  const wanted = LANGUAGES[language].speech.toLowerCase();
  return voices.find((v) => tag(v) === wanted) ?? voices.find((v) => tag(v).split("-")[0] === language);
}

export const browserTts: TTSProvider = {
  id: "browser",

  async isSupported(language) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
    return findVoice(await loadVoices(), language) !== undefined;
  },

  speak(text, language, handlers) {
    const synth = window.speechSynthesis;
    const chunks = splitForSpeech(text, MAX_UTTERANCE_CHARS);
    let stopped = false;
    // Chrome drops the events of utterances that have been garbage collected.
    let current: SpeechSynthesisUtterance | null = null;

    const next = (index: number) => {
      if (stopped) return;
      const chunk = chunks[index];
      if (chunk === undefined) {
        stopped = true;
        return handlers.onEnd();
      }
      current = new SpeechSynthesisUtterance(chunk);
      current.lang = LANGUAGES[language].speech;
      current.voice = findVoice(synth.getVoices(), language) ?? null;
      current.rate = 0.92;
      current.onend = () => next(index + 1);
      current.onerror = () => {
        if (stopped) return;
        stopped = true;
        handlers.onError();
      };
      synth.speak(current);
    };
    synth.cancel();
    next(0);

    return {
      stop: () => {
        stopped = true;
        synth.cancel();
      },
    };
  },
};
