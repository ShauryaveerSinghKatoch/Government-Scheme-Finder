import { fetchSpeech } from "@/lib/api-client";
import { MAX_TTS_CHARS } from "@/lib/schemas/api";
import { splitForSpeech } from "./chunks";
import type { TTSProvider } from "./types";

const MPEG = "audio/mpeg";

const canStream = () => typeof MediaSource !== "undefined" && MediaSource.isTypeSupported(MPEG);

/** Starts playback as soon as the first bytes arrive, which matters on slow connections. */
async function streamInto(audio: HTMLAudioElement, body: ReadableStream<Uint8Array>, signal: AbortSignal): Promise<void> {
  const source = new MediaSource();
  audio.src = URL.createObjectURL(source);
  await new Promise<void>((resolve) => source.addEventListener("sourceopen", () => resolve(), { once: true }));
  const buffer = source.addSourceBuffer(MPEG);
  const reader = body.getReader();
  void audio.play().catch(() => audio.dispatchEvent(new Event("error")));
  for (;;) {
    const { done, value } = await reader.read();
    if (signal.aborted) return;
    if (done) break;
    const appended = new Promise<void>((resolve, reject) => {
      buffer.addEventListener("updateend", () => resolve(), { once: true });
      buffer.addEventListener("error", () => reject(new Error("append failed")), { once: true });
    });
    buffer.appendBuffer(value as Uint8Array<ArrayBuffer>);
    await appended;
  }
  if (source.readyState === "open") source.endOfStream();
}

export const openaiTts: TTSProvider = {
  id: "openai",

  async isSupported() {
    return typeof Audio !== "undefined";
  },

  speak(text, language, handlers) {
    const abort = new AbortController();
    const audio = new Audio();

    const playChunk = async (chunk: string) => {
      const response = await fetchSpeech(chunk, language, abort.signal);
      const ended = new Promise<void>((resolve, reject) => {
        audio.onended = () => resolve();
        audio.onerror = () => reject(new Error("playback failed"));
      });
      // Settled later by the audio element; this only avoids an "unhandled" warning if loading fails first.
      ended.catch(() => {});
      try {
        if (canStream() && response.body) {
          await streamInto(audio, response.body, abort.signal);
        } else {
          audio.src = URL.createObjectURL(await response.blob());
          await audio.play();
        }
        if (!abort.signal.aborted) await ended;
      } finally {
        URL.revokeObjectURL(audio.src);
      }
    };

    void (async () => {
      try {
        for (const chunk of splitForSpeech(text, MAX_TTS_CHARS)) {
          if (abort.signal.aborted) return;
          await playChunk(chunk);
        }
        if (!abort.signal.aborted) handlers.onEnd();
      } catch {
        if (!abort.signal.aborted) handlers.onError();
      }
    })();

    return {
      stop: () => {
        abort.abort();
        audio.pause();
      },
    };
  },
};
