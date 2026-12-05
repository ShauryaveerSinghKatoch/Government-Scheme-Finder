import { ApiError, postAudio } from "@/lib/api-client";
import type { Language } from "@/lib/i18n/languages";
import { MAX_AUDIO_SECONDS } from "@/lib/schemas/api";
import type { STTProvider, SttErrorCode, SttHandlers, SttSession } from "./types";

const MIME_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
/** Enough for speech, and small enough for slow networks (about 3 KB per second). */
const BITS_PER_SECOND = 24_000;

const REPORTABLE: readonly string[] = [
  "AUDIO_EMPTY", "AUDIO_TOO_LARGE", "AUDIO_UNSUPPORTED", "NETWORK", "RATE_LIMITED", "SERVICE_BUSY", "NOT_CONFIGURED",
] satisfies SttErrorCode[];

/** Records with MediaRecorder and transcribes on our server, which calls OpenAI. */
export const openaiStt: STTProvider = {
  id: "openai",

  isSupported() {
    return (
      typeof window !== "undefined" &&
      typeof MediaRecorder !== "undefined" &&
      typeof navigator.mediaDevices?.getUserMedia === "function"
    );
  },

  start(language: Language, handlers: SttHandlers): SttSession {
    const abort = new AbortController();
    let recorder: MediaRecorder | null = null;
    let stopRequested = false;

    const run = async () => {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
        });
      } catch (error) {
        const denied = error instanceof DOMException && error.name === "NotAllowedError";
        if (!abort.signal.aborted) handlers.onError(denied ? "MIC_DENIED" : "MIC_MISSING", false);
        return;
      }
      const release = () => stream.getTracks().forEach((track) => track.stop());
      if (abort.signal.aborted) return release();
      if (stopRequested) {
        release();
        return handlers.onError("AUDIO_EMPTY", false);
      }

      const mimeType = MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
      const chunks: Blob[] = [];
      let startedAt = 0;
      let blob: Blob;
      try {
        recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: BITS_PER_SECOND });
        const active = recorder;
        blob = await new Promise<Blob>((resolve, reject) => {
          active.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
          active.onerror = () => reject(new Error("recorder failed"));
          active.onstop = () => resolve(new Blob(chunks, { type: active.mimeType }));
          active.start(1_000);
          startedAt = performance.now();
          setTimeout(() => active.state !== "inactive" && active.stop(), MAX_AUDIO_SECONDS * 1_000);
        });
      } catch {
        if (!abort.signal.aborted) handlers.onError("AUDIO_UNSUPPORTED", false);
        return;
      } finally {
        release();
      }
      if (abort.signal.aborted) return;

      handlers.onProcessing();
      try {
        const seconds = (performance.now() - startedAt) / 1_000;
        const { transcript } = await postAudio(blob, seconds, language, abort.signal);
        if (!abort.signal.aborted) handlers.onResult(transcript);
      } catch (error) {
        if (abort.signal.aborted) return;
        const code = error instanceof ApiError && REPORTABLE.includes(error.code) ? error.code : "INTERNAL";
        handlers.onError(code as SttErrorCode, false);
      }
    };
    void run();

    const stopRecorder = () => {
      stopRequested = true;
      if (recorder && recorder.state !== "inactive") recorder.stop();
    };
    return {
      stop: stopRecorder,
      cancel: () => {
        abort.abort();
        stopRecorder();
      },
    };
  },
};
