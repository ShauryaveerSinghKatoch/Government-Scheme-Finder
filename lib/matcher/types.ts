import type { AskableField } from "@/lib/domain/fields";
import type { Relation } from "@/lib/domain/options";
import type { Condition, Scheme } from "@/lib/schemas/scheme";

export type Outcome = "pass" | "fail" | "unknown";
export type MatchStatus = "eligible" | "likely_eligible" | "need_more_info" | "not_eligible";

export interface Fact {
  value: string | number | boolean;
  confidence: number;
}
export type Facts = Partial<Record<Condition["field"], Fact>>;

/** A person (or the household) the rules are evaluated against. */
export interface Subject {
  /** "self" or a family member id. */
  id: string;
  relation: Relation | "self";
  facts: Facts;
}

export interface SubjectMatch {
  subjectId: string;
  relation: Relation | "self";
  status: MatchStatus;
  /** 0–100: weighted share of rules that pass. */
  score: number;
  passed: Condition[];
  failed: Condition[];
  unknown: Condition[];
}

export interface SchemeMatch {
  scheme: Scheme;
  /** Status and score of the best-matching person. */
  status: MatchStatus;
  score: number;
  /** Best first. Always has at least one entry. */
  subjects: SubjectMatch[];
}

export interface MissingField {
  subjectId: string;
  relation: Relation | "self";
  field: AskableField;
  reason: "unknown" | "contradiction";
  /** How much an answer would help decide open schemes; higher is more useful. */
  relevance: number;
}
