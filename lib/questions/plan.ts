import {
  CORE_FIELDS, MAX_QUESTIONS_PER_TURN, MAX_REFINE_CHIPS, MAX_TOTAL_QUESTIONS, SECONDARY_FIELDS, TOP_RESULTS, tierOf,
} from "@/lib/config/questions";
import { FIELD_META, type AskableField, type ProfileFieldName } from "@/lib/domain/fields";
import { RELATION_GENDER, type EducationLevel, type Relation } from "@/lib/domain/options";
import { isPromising, matchSchemes } from "@/lib/matcher/match";
import { missingKey, pickMissingFields } from "@/lib/matcher/missing";
import type { MatchStatus, MissingField } from "@/lib/matcher/types";
import { setProfileField } from "@/lib/profile/merge";
import type { FamilyMember, Profile } from "@/lib/schemas/profile";
import type { RuleNode, Scheme } from "@/lib/schemas/scheme";

/** "collecting" may ask questions; "results" never does. It only goes back when the person clears their data. */
export type ConversationPhase = "collecting" | "results";

export type Plan =
  | { action: "ask"; questions: MissingField[] }
  | { action: "results"; reason: "already-shown" | "limit-reached" | "nothing-useful-left" };

export interface PlanInput {
  profile: Profile;
  schemes: readonly Scheme[];
  phase: ConversationPhase;
  /** `missingKey` of every question asked so far. Being asked counts, whatever the answer was. */
  asked: readonly string[];
  familyMentioned: boolean;
}

/** Decides the next step: at most two questions, or results. Pure and deterministic. */
export function planNext({ profile, schemes, phase, asked, familyMentioned }: PlanInput): Plan {
  if (phase === "results") return { action: "results", reason: "already-shown" };
  const done = new Set(asked);
  const budget = Math.min(MAX_TOTAL_QUESTIONS - done.size, MAX_QUESTIONS_PER_TURN);
  if (budget <= 0) return { action: "results", reason: "limit-reached" };

  const question = (field: AskableField): MissingField => ({
    subjectId: "self",
    relation: "self",
    field,
    reason: conflicted(profile, field) ? "contradiction" : "unknown",
    relevance: 1,
  });
  const notAsked = (field: AskableField) => !done.has(missingKey({ subjectId: "self", field }));

  const core = CORE_FIELDS.filter((f) => notAsked(f) && (isMissing(profile, f) || conflicted(profile, f)));
  if (core.length > 0) return { action: "ask", questions: core.slice(0, budget).map(question) };

  const secondary = SECONDARY_FIELDS.filter(
    ({ field, askIf }) => notAsked(field) && isMissing(profile, field) && askIf({ profile, familyMentioned }),
  )
    .map(({ field }) => ({ ...question(field), relevance: countAffectedSchemes(field, profile, schemes) }))
    .filter((q) => q.relevance > 0)
    .sort((a, b) => b.relevance - a.relevance);
  if (secondary.length > 0) return { action: "ask", questions: secondary.slice(0, budget) };

  return { action: "results", reason: "nothing-useful-left" };
}

const conflicted = (profile: Profile, field: AskableField) =>
  profile.contradictions.some((c) => c.subjectId === "self" && c.field === field);

function isMissing(profile: Profile, field: AskableField): boolean {
  if (field === "familyMembers") {
    return profile.familyMembers.length === 0 || profile.familyMembers.some((m) => m.age === null);
  }
  return (profile[field]?.value ?? null) === null;
}

/**
 * How many schemes some answer to `field` would really move: from a match to "does not match",
 * or from "need more info" to a match within the first results. 0 means the question is pointless.
 */
export function countAffectedSchemes(field: AskableField, profile: Profile, schemes: readonly Scheme[]): number {
  const before = new Map<string, MatchStatus>(matchSchemes(profile, schemes).map((m) => [m.scheme.id, m.status]));
  const affected = new Set<string>();

  for (const candidate of possibleProfiles(field, profile, schemes)) {
    const after = matchSchemes(candidate, schemes);
    const afterStatus = new Map(after.map((m) => [m.scheme.id, m.status]));
    for (const [id, status] of before) {
      if (isPromising({ status }) && (afterStatus.get(id) ?? "not_eligible") === "not_eligible") affected.add(id);
    }
    for (const match of after.slice(0, TOP_RESULTS)) {
      // A scheme that is not listed yet is one we know nothing relevant about.
      const was = before.get(match.scheme.id) ?? "need_more_info";
      if (was === "need_more_info" && isPromising(match)) affected.add(match.scheme.id);
    }
  }
  return affected.size;
}

/** The profile as it would be for each answer that could make a difference. */
function possibleProfiles(field: AskableField, profile: Profile, schemes: readonly Scheme[]): Profile[] {
  if (field !== "familyMembers") {
    return possibleValues(field, schemes).map((value) => setProfileField(profile, field, value));
  }
  const ages = possibleValues("age", schemes) as number[];
  if (profile.familyMembers.length === 0) {
    const children: Relation[] = ["daughter", "son"];
    return children.flatMap((relation) =>
      ages.flatMap((age) => [null, true].map((isStudent) => ({ ...profile, familyMembers: [child(relation, age, isStudent)] }))),
    );
  }
  return profile.familyMembers
    .filter((m) => m.age === null)
    .flatMap((member) =>
      ages
        .filter((age) => age >= minimumAge(member.educationLevel))
        .map((age) => ({
          ...profile,
          familyMembers: profile.familyMembers.map((m) => (m.id === member.id ? { ...m, age } : m)),
        })),
    );
}

/** Someone in college is not six years old, so such ages must not make a question look useful. */
const minimumAge = (level: EducationLevel | null) =>
  level && ["higher-secondary", "diploma-iti", "undergraduate", "postgraduate"].includes(level) ? 15 : 0;

const child = (relation: Relation, age: number, isStudent: boolean | null): FamilyMember => ({
  id: "possible", relation, age, gender: RELATION_GENDER[relation] ?? null, maritalStatus: null, isStudent,
  occupation: null, educationLevel: null, disabilityPercent: null, isPregnantOrLactating: null, confidence: 1,
  sourceText: null,
});

/** Every option, or for numbers the values on and around each limit used in the rules. */
function possibleValues(field: ProfileFieldName, schemes: readonly Scheme[]): (string | number | boolean)[] {
  const meta = FIELD_META[field];
  if (meta.kind === "enum") return [...meta.options];
  if (meta.kind === "boolean") return [true, false];
  if (meta.kind === "text") return [];

  const values = new Set<number>([meta.min]);
  const visit = (node: RuleNode): void => {
    if ("any" in node) return node.any.forEach(visit);
    if ("all" in node) return node.all.forEach(visit);
    if (node.field !== field) return;
    for (const limit of [node.value].flat()) {
      if (typeof limit !== "number") continue;
      for (const value of [limit - meta.step, limit, limit + meta.step]) {
        if (value >= meta.min && value <= meta.max) values.add(value);
      }
    }
  };
  for (const scheme of schemes) for (const { rule } of scheme.eligibility) visit(rule);
  return [...values];
}

/**
 * Unknown details that could still change some scheme, most useful first. They are only offered
 * as optional chips next to the results; nothing here is ever asked by itself.
 */
export function refineFields(profile: Profile, schemes: readonly Scheme[], declined: readonly string[]): MissingField[] {
  const context = { profile, familyMentioned: true };
  return pickMissingFields(profile, schemes, new Set(declined), Number.POSITIVE_INFINITY)
    .filter((m) => {
      if (m.subjectId !== "self") return true;
      // Core details are always on screen in the "Your details" panel.
      if (tierOf(m.field) === "core") return false;
      return SECONDARY_FIELDS.find((s) => s.field === m.field)?.askIf(context) ?? true;
    })
    .slice(0, MAX_REFINE_CHIPS);
}

/** Progress of the details that matter most, for the meter in the "Your details" panel. */
export function completeness(profile: Profile): { known: number; total: number } {
  const fields: AskableField[] = [
    ...CORE_FIELDS,
    ...SECONDARY_FIELDS.filter((s) => s.field !== "familyMembers" && s.askIf({ profile, familyMentioned: false })).map((s) => s.field),
  ];
  return { known: fields.filter((f) => !isMissing(profile, f)).length, total: fields.length };
}
