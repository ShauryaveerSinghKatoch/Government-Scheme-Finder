import {
  CASTE_CATEGORIES, EDUCATION_LEVELS, GENDERS, HOUSING_STATUSES, MARITAL_STATUSES, OCCUPATIONS,
  RATION_CARD_TYPES, RURAL_URBAN,
} from "./options";
import { STATES } from "./states";

/** Scalar profile fields, in the order the "Your details" card shows them. */
export const PROFILE_FIELDS = [
  "state", "district", "ruralUrban", "age", "gender", "maritalStatus", "occupation", "annualFamilyIncome",
  "landHoldingAcres", "casteCategory", "minority", "disabilityPercent", "bplCard", "rationCardType",
  "isPregnantOrLactating", "educationLevel", "hasBankAccount", "housingStatus",
] as const;
export type ProfileFieldName = (typeof PROFILE_FIELDS)[number];

/** Fields that may be asked about; `familyMembers` is a list rather than a scalar. */
export const ASKABLE_FIELDS = [...PROFILE_FIELDS, "familyMembers"] as const;
export type AskableField = (typeof ASKABLE_FIELDS)[number];

/** Fields that can differ per person and are therefore stored on family members too. */
export const MEMBER_FIELDS = [
  "age", "gender", "maritalStatus", "occupation", "educationLevel", "disabilityPercent", "isPregnantOrLactating",
] as const;
export type MemberFieldName = (typeof MEMBER_FIELDS)[number];

export function isMemberField(field: string): field is MemberFieldName {
  return (MEMBER_FIELDS as readonly string[]).includes(field);
}

export type FieldMeta =
  | { kind: "text" }
  | { kind: "number"; min: number; max: number; step: number; money?: boolean }
  | { kind: "boolean" }
  | { kind: "enum"; options: readonly string[] };

export const FIELD_META: Record<ProfileFieldName, FieldMeta> = {
  state: { kind: "enum", options: STATES },
  district: { kind: "text" },
  ruralUrban: { kind: "enum", options: RURAL_URBAN },
  age: { kind: "number", min: 0, max: 120, step: 1 },
  gender: { kind: "enum", options: GENDERS },
  maritalStatus: { kind: "enum", options: MARITAL_STATUSES },
  occupation: { kind: "enum", options: OCCUPATIONS },
  annualFamilyIncome: { kind: "number", min: 0, max: 1_000_000_000, step: 1000, money: true },
  landHoldingAcres: { kind: "number", min: 0, max: 100_000, step: 0.01 },
  casteCategory: { kind: "enum", options: CASTE_CATEGORIES },
  minority: { kind: "boolean" },
  disabilityPercent: { kind: "number", min: 0, max: 100, step: 1 },
  bplCard: { kind: "boolean" },
  rationCardType: { kind: "enum", options: RATION_CARD_TYPES },
  isPregnantOrLactating: { kind: "boolean" },
  educationLevel: { kind: "enum", options: EDUCATION_LEVELS },
  hasBankAccount: { kind: "boolean" },
  housingStatus: { kind: "enum", options: HOUSING_STATUSES },
};
