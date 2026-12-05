import "server-only";

const read = (name: string): string | null => process.env[name]?.trim() || null;

/** Read on each call, so tests and runtime configuration changes are picked up. */
export const env = {
  get openaiApiKey() { return read("OPENAI_API_KEY"); },
  get openaiModel() { return read("OPENAI_MODEL"); },
  get openaiSttModel() { return read("OPENAI_STT_MODEL"); },
  get openaiTtsModel() { return read("OPENAI_TTS_MODEL"); },
  get openaiTtsVoice() { return read("OPENAI_TTS_VOICE") ?? "coral"; },
  /** Empty = let the model use its default. */
  get openaiReasoningEffort() { return read("OPENAI_REASONING_EFFORT"); },
  get sttProvider() { return read("STT_PROVIDER") === "openai" ? "openai" : "browser"; },
  get ttsProvider() { return read("TTS_PROVIDER") === "openai" ? "openai" : "browser"; },
  /** Number of reverse proxies that append to X-Forwarded-For. 0 = header is not trusted. */
  get trustedProxyHops() {
    const hops = Number(read("TRUSTED_PROXY_HOPS") ?? "1");
    return Number.isInteger(hops) && hops >= 0 ? hops : 1;
  },
};

/** The only configuration the browser ever sees: which providers exist, never keys or model names. */
export interface VoiceConfig {
  sttProvider: "browser" | "openai";
  ttsProvider: "browser" | "openai";
  openaiStt: boolean;
  openaiTts: boolean;
}

export function voiceConfig(): VoiceConfig {
  const openaiStt = Boolean(env.openaiApiKey && env.openaiSttModel);
  const openaiTts = Boolean(env.openaiApiKey && env.openaiTtsModel);
  return {
    sttProvider: env.sttProvider === "openai" && openaiStt ? "openai" : "browser",
    ttsProvider: env.ttsProvider === "openai" && openaiTts ? "openai" : "browser",
    openaiStt,
    openaiTts,
  };
}
