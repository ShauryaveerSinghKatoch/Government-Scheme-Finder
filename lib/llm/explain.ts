import "server-only";
import { z } from "zod";
import { describeCondition, localize, personLabel } from "@/lib/i18n/describe";
import { fmt, getDictionary, templateLanguage } from "@/lib/i18n/dictionary";
import { LANGUAGES, type Language } from "@/lib/i18n/languages";
import type { SchemeMatch } from "@/lib/matcher";
import { EXPLANATION_SYSTEM_PROMPT, explanationUserPrompt } from "@/lib/prompts/explanation";
import type { Explanation, ExplainResponse } from "@/lib/schemas/api";
import type { Profile } from "@/lib/schemas/profile";
import { AppError } from "@/lib/server/errors";
import { completeStructured } from "./client";
import { compactProfile } from "./extract";
import { checkedText } from "./guard";

const explanationsSchema = z.object({
  explanations: z.array(z.object({ schemeId: z.string(), text: z.string() })),
});

/** Everything the model may talk about, and nothing else. */
function groundingRecord(match: SchemeMatch, language: Language) {
  const dict = getDictionary("en");
  const { scheme } = match;
  const best = match.subjects[0]!;
  const pick = language === "hi" || language === "mr" ? "hi" : "en";
  return {
    schemeId: scheme.id,
    name: scheme.name[pick],
    description: scheme.description[pick],
    benefits: scheme.benefits.map((b) => b[pick]),
    matchedFor: personLabel(dict, best.relation, scheme.beneficiary),
    matchedOn: best.passed.map((c) => describeCondition(dict, c)),
    unknown: best.unknown.map((c) => describeCondition(dict, c)),
    manualChecks: scheme.manualChecks.map((c) => c[pick]),
  };
}

export function templateExplanation(match: SchemeMatch, requested: Language): Explanation {
  const language = templateLanguage(requested);
  const dict = getDictionary(language);
  const best = match.subjects[0]!;
  const details = (conditions: typeof best.passed) =>
    [...new Set(conditions.map((c) => describeCondition(dict, c)))].slice(0, 3).join(", ");
  const text = fmt(dict.template.explanation, {
    name: localize(match.scheme.name, language),
    description: localize(match.scheme.description, language),
    reason: best.passed.length > 0 ? fmt(dict.template.reason, { details: details(best.passed) }) : "",
    check:
      best.unknown.length > 0
        ? fmt(dict.template.checkUnknown, { details: details(best.unknown) })
        : dict.template.checkOffice,
  });
  return { schemeId: match.scheme.id, text: text.replace(/\s+/g, " ").trim(), language, source: "template" };
}

export async function explainMatches(
  profile: Profile,
  matches: readonly SchemeMatch[],
  language: Language,
): Promise<ExplainResponse> {
  if (matches.length === 0) return { explanations: [] };
  const records = matches.map((m) => groundingRecord(m, language));
  const person = compactProfile(profile);

  let written: z.infer<typeof explanationsSchema> | null = null;
  try {
    written = await completeStructured({
      schema: explanationsSchema,
      name: "scheme_explanations",
      system: EXPLANATION_SYSTEM_PROMPT,
      user: explanationUserPrompt({ languageName: LANGUAGES[language].english, person, schemes: records }),
      maxTokens: 4000,
    });
  } catch (error) {
    console.warn(`[llm/explain] using templates: ${error instanceof AppError ? error.message : "unexpected error"}`);
  }

  const personText = JSON.stringify(person);
  const explanations = matches.map((match, i): Explanation => {
    const raw = written?.explanations.find((e) => e.schemeId === match.scheme.id)?.text;
    const text = raw ? checkedText(raw, JSON.stringify(records[i]) + personText) : null;
    return text
      ? { schemeId: match.scheme.id, text, language, source: "llm" }
      : templateExplanation(match, language);
  });
  return { explanations };
}
