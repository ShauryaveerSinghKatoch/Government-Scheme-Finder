import "server-only";
import { z } from "zod";
import { FIELD_META } from "@/lib/domain/fields";
import { fallbackQuestion } from "@/lib/i18n/describe";
import { getDictionary, templateLanguage } from "@/lib/i18n/dictionary";
import { LANGUAGES, type Language } from "@/lib/i18n/languages";
import { missingKey, type MissingField } from "@/lib/matcher";
import { FOLLOWUP_SYSTEM_PROMPT, followupUserPrompt } from "@/lib/prompts/followup";
import type { FollowupQuestion } from "@/lib/schemas/api";
import type { Profile } from "@/lib/schemas/profile";
import { AppError } from "@/lib/server/errors";
import { completeStructured } from "./client";
import { checkedText } from "./guard";

const questionsSchema = z.object({
  questions: z.array(z.object({ key: z.string(), question: z.string() })),
});

export async function writeFollowups(
  profile: Profile,
  missing: readonly MissingField[],
  language: Language,
): Promise<FollowupQuestion[]> {
  const items = missing.map((m) => {
    const meta = m.field === "familyMembers" ? null : FIELD_META[m.field];
    return {
      key: missingKey(m),
      field: m.field,
      person: m.relation === "self" ? "the speaker" : `the speaker's ${m.relation}`,
      reason: m.reason,
      statements:
        profile.contradictions.find((c) => c.subjectId === m.subjectId && c.field === m.field)?.statements ?? [],
      options: meta?.kind === "enum" && m.field !== "state" ? meta.options : [],
    };
  });

  let written = new Map<string, string>();
  try {
    const result = await completeStructured({
      schema: questionsSchema,
      name: "followup_questions",
      system: FOLLOWUP_SYSTEM_PROMPT,
      user: followupUserPrompt({ languageName: LANGUAGES[language].english, items }),
      maxTokens: 1500,
    });
    written = new Map(result.questions.map((q) => [q.key, q.question]));
  } catch (error) {
    console.warn(`[llm/followup] using dictionary: ${error instanceof AppError ? error.message : "unexpected error"}`);
  }

  const source = JSON.stringify(items);
  return missing.map((m) => {
    const raw = written.get(missingKey(m));
    const text = raw ? checkedText(raw, source) : null;
    if (text) return { ...m, text, language };
    const fallback = templateLanguage(language);
    return { ...m, text: fallbackQuestion(getDictionary(fallback), m), language: fallback };
  });
}
