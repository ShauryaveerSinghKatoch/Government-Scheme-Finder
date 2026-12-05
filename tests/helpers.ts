import type { ProfileFieldName } from "@/lib/domain/fields";
import { emptyExtraction, type ExtractedMember, type Extraction } from "@/lib/schemas/extraction";
import { emptyProfile, type FamilyMember, type Profile } from "@/lib/schemas/profile";
import type { EligibilityRule, RuleNode, Scheme } from "@/lib/schemas/scheme";

export function profileWith(
  values: Partial<Record<ProfileFieldName, string | number | boolean>>,
  familyMembers: FamilyMember[] = [],
  confidence = 0.95,
): Profile {
  const profile = emptyProfile() as unknown as Record<string, unknown>;
  for (const [name, value] of Object.entries(values)) {
    profile[name] = {
      value, confidence, sourceText: null, ...(name === "landHoldingAcres" ? { raw: null, note: null } : {}),
    };
  }
  return { ...(profile as unknown as Profile), familyMembers };
}

export function member(overrides: Partial<FamilyMember> & Pick<FamilyMember, "relation">): FamilyMember {
  return {
    id: "m1", age: null, gender: null, maritalStatus: null, isStudent: null, occupation: null, educationLevel: null,
    disabilityPercent: null, isPregnantOrLactating: null, confidence: 0.95, sourceText: null, ...overrides,
  };
}

export function extractedMember(
  overrides: Partial<ExtractedMember> & Pick<ExtractedMember, "relation">,
): ExtractedMember {
  return {
    existingId: null, age: null, gender: null, maritalStatus: null, isStudent: null, occupation: null,
    educationLevel: null, disabilityPercent: null, isPregnantOrLactating: null, confidence: 0.95, sourceText: "said",
    ...overrides,
  };
}

export const extraction = (overrides: Partial<Extraction>): Extraction => ({ ...emptyExtraction(), ...overrides });

export const said = <T>(value: T, confidence = 0.95) => ({ value, confidence, sourceText: `said ${String(value)}` });

export const rule = (node: RuleNode, weight = 1): EligibilityRule => ({
  rule: node, weight, needsVerification: true, comment: "test",
});

export function scheme(overrides: Partial<Scheme> & Pick<Scheme, "eligibility">): Scheme {
  const text = { en: "x", hi: "x" };
  return {
    id: "test", name: text, ministry: "x", level: "central", applicableStates: [], category: "agriculture",
    description: text, benefits: [text], beneficiary: "self", manualChecks: [], documents: [], applicationUrl: null,
    sources: [], lastVerified: null, todo: null, ...overrides,
  };
}
