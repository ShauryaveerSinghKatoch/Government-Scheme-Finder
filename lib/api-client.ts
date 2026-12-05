import type { ErrorCode } from "@/lib/i18n/dictionary";
import type { Language } from "@/lib/i18n/languages";
import type { MissingField } from "@/lib/matcher/types";
import type { ConversationPhase } from "@/lib/questions/plan";
import type {
  ApiErrorBody, ExplainResponse, ExtractResponse, FollowupResponse, MatchResponse, SttResponse,
} from "@/lib/schemas/api";
import type { Profile } from "@/lib/schemas/profile";

export class ApiError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
    this.name = "ApiError";
  }
}

/** Long enough for slow mobile networks plus the server's own retries. */
const TIMEOUT_MS = 70_000;

/** `AbortSignal.any` is missing in browsers older than 2023, which are common on budget phones. */
function withTimeout(signal: AbortSignal | undefined): { signal: AbortSignal; done: () => void } {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, TIMEOUT_MS);
  if (signal?.aborted) abort();
  signal?.addEventListener("abort", abort);
  return {
    signal: controller.signal,
    done: () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    },
  };
}

async function post(route: string, body: BodyInit, language: Language, signal?: AbortSignal, json = true): Promise<Response> {
  const combined = withTimeout(signal);
  let response: Response;
  try {
    response = await fetch(`/api/${route}`, {
      method: "POST",
      body,
      headers: { "x-app-language": language, ...(json ? { "Content-Type": "application/json" } : {}) },
      signal: combined.signal,
    });
  } catch (error) {
    combined.done();
    if (signal?.aborted) throw error;
    throw new ApiError("NETWORK");
  }
  if (!response.ok) {
    combined.done();
    const parsed = (await response.json().catch(() => null)) as ApiErrorBody | null;
    throw new ApiError(parsed?.error?.code ?? "INTERNAL");
  }
  return response;
}

async function postJson<T>(route: string, body: unknown, language: Language, signal?: AbortSignal): Promise<T> {
  const response = await post(route, JSON.stringify(body), language, signal);
  try {
    return (await response.json()) as T;
  } catch (error) {
    // The connection dropped while the body was still arriving.
    if (signal?.aborted) throw error;
    throw new ApiError("NETWORK");
  }
}

export const extractProfile = (
  body: {
    transcript: string;
    language: Language;
    existingProfile: Profile;
    asked: Pick<MissingField, "subjectId" | "field">[];
  },
  signal?: AbortSignal,
) => postJson<ExtractResponse>("extract", body, body.language, signal);

export const fetchMatches = (
  body: { profile: Profile; phase: ConversationPhase; asked: string[]; declined: string[]; familyMentioned: boolean },
  language: Language,
  signal?: AbortSignal,
) => postJson<MatchResponse>("match", body, language, signal);

export const fetchFollowups = (profile: Profile, missingFields: MissingField[], language: Language, signal?: AbortSignal) =>
  postJson<FollowupResponse>("followup", { profile, missingFields, language }, language, signal);

export const fetchExplanations = (profile: Profile, schemeIds: string[], language: Language, signal?: AbortSignal) =>
  postJson<ExplainResponse>("explain", { profile, schemeIds, language }, language, signal);

export const fetchSpeech = (text: string, language: Language, signal?: AbortSignal) =>
  post("tts", JSON.stringify({ text, language }), language, signal);

export async function postAudio(
  audio: Blob,
  durationSeconds: number,
  language: Language,
  signal?: AbortSignal,
): Promise<SttResponse> {
  const form = new FormData();
  form.set("audio", audio, "speech");
  form.set("language", language);
  form.set("durationSeconds", durationSeconds.toFixed(1));
  const response = await post("stt", form, language, signal, false);
  return (await response.json()) as SttResponse;
}
