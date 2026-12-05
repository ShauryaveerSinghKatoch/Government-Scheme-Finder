import { z } from "zod";
import { ASKABLE_FIELDS } from "@/lib/domain/fields";
import {
  CASTE_CATEGORIES, EDUCATION_LEVELS, GENDERS, HOUSING_STATUSES, INCOME_PERIODS, LAND_UNITS, MARITAL_STATUSES,
  OCCUPATIONS, RATION_CARD_TYPES, RELATIONS, RURAL_URBAN,
} from "@/lib/domain/options";
import { STATES } from "@/lib/domain/states";

/**
 * What the extractor (LLM or offline heuristic) returns for ONE utterance.
 *
 * Structured Outputs need every key present, so this uses `.nullable()` and never `.optional()`.
 * Numeric bounds are left out here and enforced while merging, because strict mode supports only
 * part of JSON Schema. Income and land stay as spoken; code does the arithmetic, not the model.
 */
const said = <T extends z.ZodType>(value: T) =>
  z.object({ value, confidence: z.number(), sourceText: z.string() }).nullable();

export const extractedMemberSchema = z.object({
  existingId: z.string().nullable().describe("id of the known family member this refers to, or null for a new one"),
  relation: z.enum(RELATIONS),
  age: z.number().nullable(),
  gender: z.enum(GENDERS).nullable(),
  maritalStatus: z.enum(MARITAL_STATUSES).nullable(),
  isStudent: z.boolean().nullable(),
  occupation: z.enum(OCCUPATIONS).nullable(),
  educationLevel: z.enum(EDUCATION_LEVELS).nullable(),
  disabilityPercent: z.number().nullable(),
  isPregnantOrLactating: z.boolean().nullable(),
  confidence: z.number(),
  sourceText: z.string(),
});
export type ExtractedMember = z.infer<typeof extractedMemberSchema>;

export const extractionSchema = z.object({
  state: said(z.enum(STATES)),
  district: said(z.string()),
  ruralUrban: said(z.enum(RURAL_URBAN)),
  age: said(z.number()),
  gender: said(z.enum(GENDERS)),
  maritalStatus: said(z.enum(MARITAL_STATUSES)),
  occupation: said(z.enum(OCCUPATIONS)),
  income: z
    .object({
      amount: z.number().describe("in rupees, as spoken: '2 lakh' = 200000, '20 hazaar' = 20000"),
      period: z.enum(INCOME_PERIODS),
      confidence: z.number(),
      sourceText: z.string(),
    })
    .nullable(),
  land: z
    .object({ amount: z.number(), unit: z.enum(LAND_UNITS), confidence: z.number(), sourceText: z.string() })
    .nullable(),
  casteCategory: said(z.enum(CASTE_CATEGORIES)),
  minority: said(z.boolean()),
  disabilityPercent: said(z.number()),
  bplCard: said(z.boolean()),
  rationCardType: said(z.enum(RATION_CARD_TYPES)),
  isPregnantOrLactating: said(z.boolean()),
  educationLevel: said(z.enum(EDUCATION_LEVELS)),
  hasBankAccount: said(z.boolean()),
  housingStatus: said(z.enum(HOUSING_STATUSES)),
  familyMembers: z.array(extractedMemberSchema),
  corrections: z
    .array(z.enum(ASKABLE_FIELDS))
    .describe("fields of the speaker that this message explicitly corrects"),
  contradictions: z.array(
    z.object({
      subjectId: z.string().describe("'self' or the id of a known family member"),
      field: z.enum(ASKABLE_FIELDS),
      statements: z.array(z.string()),
    }),
  ),
});
export type Extraction = z.infer<typeof extractionSchema>;

export function emptyExtraction(): Extraction {
  return {
    state: null, district: null, ruralUrban: null, age: null, gender: null, maritalStatus: null, occupation: null,
    income: null, land: null, casteCategory: null, minority: null, disabilityPercent: null, bplCard: null,
    rationCardType: null, isPregnantOrLactating: null, educationLevel: null, hasBankAccount: null,
    housingStatus: null, familyMembers: [], corrections: [], contradictions: [],
  };
}
