import { PROFILE_FIELDS } from "@/lib/domain/fields";
import type { Relation } from "@/lib/domain/options";
import type { FamilyMember, Profile } from "@/lib/schemas/profile";
import type { Facts, Subject } from "./types";

/** Facts a relative shares with the speaker because they describe the household. */
const HOUSEHOLD_FIELDS = [
  "state", "district", "ruralUrban", "annualFamilyIncome", "bplCard", "rationCardType", "housingStatus", "minority",
] as const;

/** Caste category follows descent, so it is not carried over to spouses or in-laws. */
export const BLOOD_RELATIONS: ReadonlySet<Relation | "self"> = new Set<Relation>([
  "son", "daughter", "father", "mother", "brother", "sister", "grandson", "granddaughter",
]);

/** An inherited fact is an inference, so it can never be more certain than this. */
const INHERITED_CONFIDENCE = 0.7;

export function selfSubject(profile: Profile): Subject {
  const facts: Facts = {};
  for (const name of PROFILE_FIELDS) {
    const field = profile[name];
    if (field && field.value !== null) facts[name] = { value: field.value, confidence: field.confidence };
  }
  if (facts.gender?.value === "male" && !facts.isPregnantOrLactating) {
    facts.isPregnantOrLactating = { value: false, confidence: facts.gender.confidence };
  }
  return { id: "self", relation: "self", facts };
}

export function memberSubject(member: FamilyMember, profile: Profile): Subject {
  const self = selfSubject(profile).facts;
  const facts: Facts = { relation: { value: member.relation, confidence: 1 } };

  const inherited = BLOOD_RELATIONS.has(member.relation)
    ? ([...HOUSEHOLD_FIELDS, "casteCategory"] as const)
    : HOUSEHOLD_FIELDS;
  for (const name of inherited) {
    const fact = self[name];
    if (fact) facts[name] = { value: fact.value, confidence: Math.min(fact.confidence, INHERITED_CONFIDENCE) };
  }

  const own = {
    age: member.age,
    gender: member.gender,
    maritalStatus: member.maritalStatus,
    occupation: member.isStudent ? "student" : member.occupation,
    educationLevel: member.educationLevel,
    disabilityPercent: member.disabilityPercent,
    isPregnantOrLactating: member.isPregnantOrLactating ?? (member.gender === "male" ? false : null),
  } as const;
  for (const [name, value] of Object.entries(own) as [keyof typeof own, string | number | boolean | null][]) {
    if (value !== null) facts[name] = { value, confidence: member.confidence };
  }
  return { id: member.id, relation: member.relation, facts };
}
