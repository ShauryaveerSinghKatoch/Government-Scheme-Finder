import { ASKABLE_FIELDS, type AskableField, type ProfileFieldName } from "@/lib/domain/fields";
import type { Profile } from "@/lib/schemas/profile";

/**
 * What the app may ask, and when it must stop. Change question behaviour here;
 * `lib/questions/plan.ts` only applies these rules, and the LLM has no say in them.
 */

/** For the whole conversation, however the questions are answered. */
export const MAX_TOTAL_QUESTIONS = 5;
export const MAX_QUESTIONS_PER_TURN = 2;
/** A secondary question must be able to move a scheme into this many first results. */
export const TOP_RESULTS = 10;
export const MAX_REFINE_CHIPS = 6;

/** Asked whenever they are missing, in this order. */
export const CORE_FIELDS = ["state", "age", "gender", "occupation", "annualFamilyIncome"] as const satisfies
  readonly ProfileFieldName[];

export interface QuestionContext {
  profile: Profile;
  /** The person spoke about children or family at some point. */
  familyMentioned: boolean;
}

interface SecondaryField {
  field: AskableField;
  /** Only worth asking in this situation, and then only if the answer would change the results. */
  askIf: (context: QuestionContext) => boolean;
}

/** Asked once no core question is left. */
export const SECONDARY_FIELDS: readonly SecondaryField[] = [
  { field: "casteCategory", askIf: () => true },
  { field: "ruralUrban", askIf: () => true },
  { field: "landHoldingAcres", askIf: ({ profile }) => profile.occupation?.value === "farmer" },
  { field: "familyMembers", askIf: ({ profile, familyMentioned }) => familyMentioned || profile.familyMembers.length > 0 },
  { field: "educationLevel", askIf: ({ profile }) => profile.occupation?.value === "student" },
];

export type QuestionTier = "core" | "secondary" | "niche";

/** Everything not listed above is niche: never asked, only offered as a "Refine your results" chip. */
export function tierOf(field: AskableField): QuestionTier {
  if ((CORE_FIELDS as readonly string[]).includes(field)) return "core";
  return SECONDARY_FIELDS.some((s) => s.field === field) ? "secondary" : "niche";
}

export const NICHE_FIELDS: readonly AskableField[] = ASKABLE_FIELDS.filter((field) => tierOf(field) === "niche");

/** Phrases that end the questions when they are the whole message ("bas" also occurs inside sentences). */
export const STOP_MESSAGES: readonly string[] = [
  "bas", "bas karo", "bas kariye", "bas itna", "bas itna hi", "bas ho gaya", "skip", "skip karo", "stop", "enough",
  "that's all", "thats all", "that is all", "बस", "बस करो", "बस कीजिए", "बस इतना", "बस इतना ही", "बस हो गया", "स्किप",
  "स्किप करो",
];

/** Phrases that end the questions wherever they occur. */
export const SHOW_RESULTS_PATTERNS: readonly RegExp[] = [
  /\bshow (?:me )?(?:the |my |all )?(?:schemes?|results?|yojanae?i?n?)(?: now)?\b/giu,
  /\b(?:yoja?na(?:ye|yen|yein|en|ein|o)?|schemes?|results?) (?:ab |abhi )?dikha(?:o|iye|iyega|do| do| dijiye|yen|ye)?\b/giu,
  /योजना[\p{L}\p{M}]* (?:अब |अभी )?(?:दिखा|दाखव)[\p{L}\p{M}]*(?: (?:दो|दीजिए))?/gu,
  /(?:स्कीम|रिजल्ट|रिज़ल्ट|नतीजे) (?:अब |अभी )?दिखा[\p{L}\p{M}]*(?: (?:दो|दीजिए))?/gu,
];

/** Whole messages that mean "I cannot answer that". */
export const DONT_KNOW_MESSAGES: readonly string[] = [
  "i don't know", "i dont know", "don't know", "dont know", "do not know", "i do not know", "not sure", "no idea",
  "pata nahi", "pata nahin", "nahi pata", "nahin pata", "mujhe nahi pata", "mujhe pata nahi", "maloom nahi",
  "malum nahi", "mujhe maloom nahi", "पता नहीं", "नहीं पता", "मुझे नहीं पता", "मुझे पता नहीं", "मालूम नहीं", "मुझे मालूम नहीं",
];

export const FAMILY_WORDS =
  /(?<![\p{L}\p{M}])(?:family|child(?:ren)?|kids?|sons?|daughters?|pariwar|parivar|bac+h+(?:ch)?[aeo]n?|bet(?:a|i|e|iy[ao]n?)|परिवार|बच्च[\p{M}\p{L}]*|बेट[\p{M}\p{L}]*|कुटुंब|मुल[\p{M}]+)(?![\p{L}\p{M}])/iu;
