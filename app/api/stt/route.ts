import { BadRequestError, toFile } from "openai";
import type { TranscriptionCreateParamsNonStreaming } from "openai/resources/audio/transcriptions";
import { isLanguage, type Language } from "@/lib/i18n/languages";
import { getOpenAI, toAppError } from "@/lib/llm/client";
import { redact } from "@/lib/redaction";
import { MAX_AUDIO_BYTES, MAX_AUDIO_SECONDS, MAX_TRANSCRIPT_CHARS, type SttResponse } from "@/lib/schemas/api";
import { sniffAudio } from "@/lib/server/audio";
import { env } from "@/lib/server/env";
import { AppError } from "@/lib/server/errors";
import { apiRoute, readLimited } from "@/lib/server/http";

export const runtime = "nodejs";
export const maxDuration = 60;

const MIN_AUDIO_BYTES = 1_000;
const MULTIPART_OVERHEAD = 10_000;

/** `gpt-transcribe` takes a `languages` list; earlier models take a single `language`. */
function languageHint(model: string, language: Language): Record<string, unknown> {
  const isEarlierModel = /^whisper|^gpt-4o/.test(model);
  // English words are mixed into most speech, so newer models get both hints.
  return isEarlierModel ? { language } : { languages: language === "en" ? ["en", "hi"] : [language, "en"] };
}

async function transcribe(bytes: Uint8Array<ArrayBuffer>, language: Language): Promise<string> {
  const model = env.openaiSttModel;
  if (!model) throw new AppError("NOT_CONFIGURED", "OPENAI_STT_MODEL is not set");
  const { extension, type } = sniffAudio(bytes);
  const client = getOpenAI();

  const run = async (hint: Record<string, unknown>) => {
    const file = await toFile(bytes, `speech.${extension}`, { type });
    const params = { file, model, response_format: "json", ...hint } as TranscriptionCreateParamsNonStreaming;
    const result = await client.audio.transcriptions.create(params, { timeout: 30_000 });
    return result.text;
  };

  try {
    return await run(languageHint(model, language));
  } catch (error) {
    // Some models reject certain language codes as a hint but still transcribe the language.
    if (error instanceof BadRequestError && /language/i.test(`${error.param} ${error.message}`)) return run({});
    throw error;
  }
}

/** Audio is held in memory for the length of the request and never written anywhere. */
export const POST = apiRoute("stt", 15, async (req) => {
  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.startsWith("multipart/form-data")) throw new AppError("BAD_REQUEST", "expected multipart");
  const raw = await readLimited(req, MAX_AUDIO_BYTES + MULTIPART_OVERHEAD, "AUDIO_TOO_LARGE");

  let form: FormData;
  try {
    form = await new Response(raw, { headers: { "content-type": contentType } }).formData();
  } catch {
    throw new AppError("BAD_REQUEST", "invalid multipart body");
  }
  const audio = form.get("audio");
  const language = form.get("language");
  const seconds = Number(form.get("durationSeconds"));
  if (!(audio instanceof File) || !isLanguage(language)) throw new AppError("BAD_REQUEST", "missing audio or language");
  if (!Number.isFinite(seconds) || seconds < 0) throw new AppError("BAD_REQUEST", "invalid duration");
  if (audio.size > MAX_AUDIO_BYTES || seconds > MAX_AUDIO_SECONDS + 2) throw new AppError("AUDIO_TOO_LARGE");
  if (audio.size < MIN_AUDIO_BYTES) throw new AppError("AUDIO_EMPTY");

  let text: string;
  try {
    text = await transcribe(new Uint8Array(await audio.arrayBuffer()), language);
  } catch (error) {
    if (error instanceof BadRequestError) throw new AppError("AUDIO_UNSUPPORTED", `OpenAI 400 ${error.code ?? ""}`);
    throw toAppError(error);
  }
  const transcript = redact(text).text.slice(0, MAX_TRANSCRIPT_CHARS);
  if (!transcript) throw new AppError("AUDIO_EMPTY");
  const response: SttResponse = { transcript };
  return Response.json(response);
});
