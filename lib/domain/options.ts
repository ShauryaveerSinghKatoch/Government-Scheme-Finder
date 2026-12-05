/** Closed vocabularies shared by the profile schema, LLM schema, matcher and UI. */
export const RURAL_URBAN = ["rural", "urban"] as const;
export const GENDERS = ["female", "male", "other"] as const;
export const MARITAL_STATUSES = ["single", "married", "widowed", "divorced", "separated"] as const;
export const OCCUPATIONS = [
  "farmer", "agricultural-labourer", "daily-wage", "street-vendor", "artisan", "self-employed",
  "salaried", "government-employee", "student", "homemaker", "unemployed", "retired", "other",
] as const;
export const CASTE_CATEGORIES = ["GEN", "OBC", "SC", "ST", "EWS"] as const;
export const RATION_CARD_TYPES = ["AAY", "PHH", "BPL", "APL", "none"] as const;
/** Current level for students, otherwise highest completed level. */
export const EDUCATION_LEVELS = [
  "none", "primary", "middle", "secondary", "higher-secondary", "diploma-iti", "undergraduate", "postgraduate",
] as const;
export const HOUSING_STATUSES = ["houseless", "kutcha", "semi-pucca", "pucca-owned", "rented"] as const;
export const RELATIONS = [
  "wife", "husband", "son", "daughter", "father", "mother", "brother", "sister", "grandson",
  "granddaughter", "father-in-law", "mother-in-law", "son-in-law", "daughter-in-law", "other",
] as const;
export const LAND_UNITS = [
  "acre", "hectare", "bigha", "biswa", "katha", "guntha", "cent", "kanal", "marla",
] as const;
export const INCOME_PERIODS = ["year", "month", "day"] as const;

export type Occupation = (typeof OCCUPATIONS)[number];
export type Gender = (typeof GENDERS)[number];
export type EducationLevel = (typeof EDUCATION_LEVELS)[number];
export type Relation = (typeof RELATIONS)[number];
export type LandUnit = (typeof LAND_UNITS)[number];
export type IncomePeriod = (typeof INCOME_PERIODS)[number];

export const RELATION_GENDER: Partial<Record<Relation, Gender>> = {
  wife: "female", daughter: "female", mother: "female", sister: "female", granddaughter: "female",
  "mother-in-law": "female", "daughter-in-law": "female",
  husband: "male", son: "male", father: "male", brother: "male", grandson: "male",
  "father-in-law": "male", "son-in-law": "male",
};
