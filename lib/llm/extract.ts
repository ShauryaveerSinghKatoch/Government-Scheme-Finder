import "server-only";
import type { AskedQuestion } from "@/lib/profile/heuristics";
import { extractHeuristically } from "@/lib/profile/heuristics";
import { LANGUAGES, type Language } from "@/lib/i18n/languages";
import { EXTRACTION_SYSTEM_PROMPT, extractionUserPrompt } from "@/lib/prompts/extraction";
import { PROFILE_FIELDS } from "@/lib/domain/fields";
import { extractionSchema, type Extraction } from "@/lib/schemas/extraction";
import type { Profile } from "@/lib/schemas/profile";
import { AppError } from "@/lib/server/errors";
import { completeStructured } from "./client";

const withoutNulls = (record: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(record).filter(([, v]) => v !== null));

/** Known values only: no confidences or quotes, so as little personal text as possible is sent. */
export function compactProfile(profile: Profile): Record<string, unknown> {
  const known: Record<string, unknown> = {};
  for (const name of PROFILE_FIELDS) {
    const value = profile[name]?.value;
    if (value !== undefined && value !== null) known[name] = value;
  }
  if (profile.familyMembers.length > 0) {
    known.familyMembers = profile.familyMembers.map((m) =>
      withoutNulls({ ...m, confidence: null, sourceText: null }),
    );
  }
  return known;
}

export async function extractFacts(input: {
  transcript: string;
  language: Language;
  profile: Profile;
  asked: AskedQuestion[];
}): Promise<{ extraction: Extraction; degraded: boolean }> {
  try {
    const extraction = await completeStructured({
      schema: extractionSchema,
      name: "citizen_facts",
      system: EXTRACTION_SYSTEM_PROMPT,
      user: extractionUserPrompt({
        transcript: input.transcript,
        languageName: LANGUAGES[input.language].english,
        known: compactProfile(input.profile),
        asked: input.asked,
      }),
      maxTokens: 4000,
    });
    return { extraction, degraded: false };
  } catch (error) {
    console.warn(`[llm/extract] using rules: ${error instanceof AppError ? error.message : "unexpected error"}`);
    return { extraction: extractHeuristically(input.transcript, input.asked), degraded: true };
  }
}
