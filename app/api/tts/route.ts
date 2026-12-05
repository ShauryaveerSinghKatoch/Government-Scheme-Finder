import { LANGUAGES } from "@/lib/i18n/languages";
import { getOpenAI, toAppError } from "@/lib/llm/client";
import { redact } from "@/lib/redaction";
import { ttsRequestSchema } from "@/lib/schemas/api";
import { env } from "@/lib/server/env";
import { AppError } from "@/lib/server/errors";
import { apiRoute, readJson } from "@/lib/server/http";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * NOTE: OpenAI retires every current /v1/audio/speech model on 6 January 2027 and names the
 * Realtime API as the replacement. Browser speech is therefore the default; see the README.
 */
export const POST = apiRoute("tts", 20, async (req) => {
  const { text, language } = await readJson(req, ttsRequestSchema);
  const model = env.openaiTtsModel;
  if (!model) throw new AppError("NOT_CONFIGURED", "OPENAI_TTS_MODEL is not set");

  try {
    const speech = await getOpenAI().audio.speech.create({
      model,
      voice: env.openaiTtsVoice,
      input: redact(text).text,
      response_format: "mp3",
      // tts-1 and tts-1-hd do not accept instructions.
      ...(model.startsWith("tts-")
        ? {}
        : { instructions: `Speak ${LANGUAGES[language].english} clearly, warmly and a little slowly.` }),
    });
    if (!speech.body) throw new AppError("SERVICE_BUSY", "empty speech response");
    return new Response(speech.body, { headers: { "Content-Type": "audio/mpeg" } });
  } catch (error) {
    throw toAppError(error);
  }
});
