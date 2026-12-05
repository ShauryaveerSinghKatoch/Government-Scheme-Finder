import { z } from "zod";
import { MAX_QUESTIONS_PER_TURN, tierOf } from "@/lib/config/questions";
import { ASKABLE_FIELDS } from "@/lib/domain/fields";
import { RELATIONS } from "@/lib/domain/options";
import type { ErrorCode } from "@/lib/i18n/dictionary";
import { LANGUAGE_CODES, type Language } from "@/lib/i18n/languages";
import type { MissingField, SchemeMatch } from "@/lib/matcher/types";
import type { Plan } from "@/lib/questions/plan";
import { profileSchema, type Profile } from "./profile";

export const MAX_TRANSCRIPT_CHARS = 2000;
export const MAX_TTS_CHARS = 900;
export const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
export const MAX_AUDIO_SECONDS = 60;
export const MAX_EXPLAIN_SCHEMES = 5;

const language = z.enum(LANGUAGE_CODES);
const subjectId = z.string().min(1).max(40);
/** `missingKey`s, e.g. "self:age". */
const keys = z.array(z.string().max(80)).max(200).default([]);

export const missingFieldSchema = z.object({
  subjectId,
  relation: z.enum([...RELATIONS, "self"]),
  field: z.enum(ASKABLE_FIELDS),
  reason: z.enum(["unknown", "contradiction"]),
  relevance: z.number(),
}) satisfies z.ZodType<MissingField>;

export const extractRequestSchema = z.object({
  transcript: z.string().trim().min(1).max(MAX_TRANSCRIPT_CHARS),
  language,
  existingProfile: profileSchema.nullable().default(null),
  /** Questions currently on screen, so that "yes" or "twenty" can be understood. */
  asked: z.array(z.object({ subjectId, field: z.enum(ASKABLE_FIELDS) })).max(5).default([]),
});
export interface ExtractResponse {
  profile: Profile;
  /** False when the message contained nothing new. */
  understood: boolean;
  /** True when the LLM was unavailable and the simple rule-based extractor was used. */
  degraded: boolean;
}

export const matchRequestSchema = z.object({
  profile: profileSchema,
  phase: z.enum(["collecting", "results"]).default("results"),
  /** Every question asked so far, answered or not. */
  asked: keys,
  /** Questions the person said they cannot or do not want to answer. */
  declined: keys,
  familyMentioned: z.boolean().default(false),
});
export interface MatchResponse {
  matches: SchemeMatch[];
  /** What happens next, decided by `planNext`. */
  plan: Plan;
  /** Optional "Refine your results" questions. */
  refine: MissingField[];
}

export const explainRequestSchema = z.object({
  profile: profileSchema,
  schemeIds: z.array(z.string().max(80)).min(1).max(MAX_EXPLAIN_SCHEMES),
  language,
});
export interface Explanation {
  schemeId: string;
  text: string;
  /** Language the text is really in; templates fall back to English. */
  language: Language;
  source: "llm" | "template";
}
export interface ExplainResponse {
  explanations: Explanation[];
}

export const followupRequestSchema = z.object({
  profile: profileSchema,
  /** Niche fields are refused here too, so no client can make the assistant ask about them. */
  missingFields: z
    .array(missingFieldSchema.refine((m) => tierOf(m.field) !== "niche"))
    .min(1)
    .max(MAX_QUESTIONS_PER_TURN),
  language,
});
export interface FollowupQuestion extends MissingField {
  text: string;
  language: Language;
}
export interface FollowupResponse {
  questions: FollowupQuestion[];
}

export const ttsRequestSchema = z.object({ text: z.string().trim().min(1).max(MAX_TTS_CHARS), language });

export interface SttResponse {
  transcript: string;
}

export interface ApiErrorBody {
  error: { code: ErrorCode; message: string };
}
