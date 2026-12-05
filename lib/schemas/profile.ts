import { z } from "zod";
import {
  CASTE_CATEGORIES, EDUCATION_LEVELS, GENDERS, HOUSING_STATUSES, LAND_UNITS, MARITAL_STATUSES, OCCUPATIONS,
  RATION_CARD_TYPES, RELATIONS, RURAL_URBAN,
} from "@/lib/domain/options";
import { ASKABLE_FIELDS } from "@/lib/domain/fields";
import { STATES } from "@/lib/domain/states";

const confidence = z.number().min(0).max(1);
const sourceText = z.string().max(500).nullable();

/** A known value plus its provenance. The whole field is `null` when unknown. */
const field = <T extends z.ZodType>(value: T) =>
  z.object({ value, confidence, sourceText }).nullable();

const age = z.number().int().min(0).max(120);
const percent = z.number().min(0).max(100);

export const landFieldSchema = z
  .object({
    /** `null` while a local unit such as bigha cannot be converted because the state is unknown. */
    value: z.number().min(0).max(100_000).nullable(),
    confidence,
    sourceText,
    /** As spoken, so the conversion can be redone when the state becomes known. */
    raw: z.object({ amount: z.number().min(0).max(1_000_000), unit: z.enum(LAND_UNITS) }).nullable(),
    note: z.string().max(300).nullable(),
  })
  .nullable();

export const familyMemberSchema = z.object({
  id: z.string().min(1).max(40),
  relation: z.enum(RELATIONS),
  age: age.nullable(),
  gender: z.enum(GENDERS).nullable(),
  maritalStatus: z.enum(MARITAL_STATUSES).nullable(),
  isStudent: z.boolean().nullable(),
  occupation: z.enum(OCCUPATIONS).nullable(),
  educationLevel: z.enum(EDUCATION_LEVELS).nullable(),
  disabilityPercent: percent.nullable(),
  isPregnantOrLactating: z.boolean().nullable(),
  confidence,
  sourceText,
});
export type FamilyMember = z.infer<typeof familyMemberSchema>;

export const contradictionSchema = z.object({
  /** "self" or a family member id. */
  subjectId: z.string().min(1).max(40),
  field: z.enum(ASKABLE_FIELDS),
  /** The conflicting statements or values. */
  statements: z.array(z.string().max(300)).max(4),
});
export type Contradiction = z.infer<typeof contradictionSchema>;

export const profileSchema = z.object({
  state: field(z.enum(STATES)),
  district: field(z.string().min(1).max(80)),
  ruralUrban: field(z.enum(RURAL_URBAN)),
  age: field(age),
  gender: field(z.enum(GENDERS)),
  maritalStatus: field(z.enum(MARITAL_STATUSES)),
  occupation: field(z.enum(OCCUPATIONS)),
  /** INR per year. */
  annualFamilyIncome: field(z.number().min(0).max(1_000_000_000)),
  landHoldingAcres: landFieldSchema,
  casteCategory: field(z.enum(CASTE_CATEGORIES)),
  minority: field(z.boolean()),
  disabilityPercent: field(percent),
  bplCard: field(z.boolean()),
  rationCardType: field(z.enum(RATION_CARD_TYPES)),
  isPregnantOrLactating: field(z.boolean()),
  educationLevel: field(z.enum(EDUCATION_LEVELS)),
  hasBankAccount: field(z.boolean()),
  housingStatus: field(z.enum(HOUSING_STATUSES)),
  familyMembers: z.array(familyMemberSchema).max(20),
  /** Unresolved conflicts the user should confirm. */
  contradictions: z.array(contradictionSchema).max(20),
});
export type Profile = z.infer<typeof profileSchema>;

export function emptyProfile(): Profile {
  return {
    state: null, district: null, ruralUrban: null, age: null, gender: null, maritalStatus: null,
    occupation: null, annualFamilyIncome: null, landHoldingAcres: null, casteCategory: null, minority: null,
    disabilityPercent: null, bplCard: null, rationCardType: null, isPregnantOrLactating: null,
    educationLevel: null, hasBankAccount: null, housingStatus: null, familyMembers: [], contradictions: [],
  };
}
