import { FIELD_META, isMemberField, type AskableField, type ProfileFieldName } from "@/lib/domain/fields";
import type { Relation } from "@/lib/domain/options";
import type { Condition, Localized, Scheme } from "@/lib/schemas/scheme";
import { fmt, type Dictionary } from "./dictionary";
import type { Language } from "./languages";

type Scalar = string | number | boolean;

export function formatRupees(amount: number): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);
}

export function optionLabel(dict: Dictionary, field: string, value: string): string {
  if (field === "relation") return (dict.relation as Record<string, string>)[value] ?? value;
  const options = (dict.options as Record<string, Record<string, string>>)[field];
  return options?.[value] ?? value;
}

/** A profile value in words: "₹2,00,000 per year", "2 acres", "Farmer". */
export function formatValue(dict: Dictionary, field: ProfileFieldName | "relation", value: Scalar): string {
  if (typeof value === "boolean") return value ? dict.profile.yes : dict.profile.no;
  if (typeof value === "string") return optionLabel(dict, field, value);
  switch (field) {
    case "annualFamilyIncome":
      return fmt(dict.profile.perYear, { value: formatRupees(value) });
    case "landHoldingAcres":
      return fmt(dict.profile.acres, { value });
    case "disabilityPercent":
      return fmt(dict.profile.percent, { value });
    case "age":
      return fmt(dict.profile.years, { value });
    default:
      return String(value);
  }
}

/** A rule condition in words: "Age: 18 to 40 years". */
export function describeCondition(dict: Dictionary, condition: Condition): string {
  const { field } = condition;
  const show = (v: Scalar) => formatValue(dict, field, v);
  const list = (values: Scalar[]) => values.map(show).join(dict.rule.or);
  const label = dict.fields[field];

  switch (condition.op) {
    case "eq":
      return `${label}: ${show(condition.value)}`;
    case "neq":
      return `${label}: ${fmt(dict.rule.not, { value: show(condition.value) })}`;
    case "in":
      return `${label}: ${list(condition.value)}`;
    case "notIn":
      return `${label}: ${fmt(dict.rule.not, { value: list(condition.value) })}`;
    case "between":
      // A lower bound just above zero only means "owns some land".
      if (field === "landHoldingAcres" && condition.value[0] < 0.1) {
        return `${label}: ${fmt(dict.rule.lte, { value: show(condition.value[1]) })}`;
      }
      return `${label}: ${fmt(dict.rule.between, { min: condition.value[0], max: show(condition.value[1]) })}`;
    case "gt":
      if (field === "landHoldingAcres" && condition.value === 0) return `${label}: ${dict.rule.hasLand}`;
      return `${label}: ${fmt(dict.rule.gt, { value: show(condition.value) })}`;
    default:
      return `${label}: ${fmt(dict.rule[condition.op], { value: show(condition.value) })}`;
  }
}

/** Scheme text in the chosen language; English if a translation is missing (Hindi for Marathi, which shares the script). */
export function localize(text: Localized, language: Language): string {
  return text[language] ?? (language === "mr" ? text.hi : text.en);
}

export function personLabel(dict: Dictionary, relation: Relation | "self", beneficiary?: Scheme["beneficiary"]): string {
  if (relation !== "self") return dict.relationYour[relation];
  return beneficiary === "household" ? dict.results.forHousehold : dict.results.forSelf;
}

/** Dictionary question, used when the LLM is unavailable or returns something unusable. */
export function fallbackQuestion(
  dict: Dictionary,
  item: { field: AskableField; relation: Relation | "self"; reason: "unknown" | "contradiction" },
): string {
  const question =
    item.relation !== "self" && isMemberField(item.field)
      ? fmt(dict.memberQuestions[item.field], { person: dict.relationYour[item.relation] })
      : dict.questions[item.field];
  return item.reason === "contradiction" ? fmt(dict.conflictQuestion, { question }) : question;
}

/** One-tap answers for a field, or null when it needs typing or speaking. */
export function quickOptions(dict: Dictionary, field: AskableField): { value: string | boolean; label: string }[] | null {
  if (field === "familyMembers" || field === "state") return null;
  const meta = FIELD_META[field];
  if (meta.kind === "boolean") {
    return [
      { value: true, label: dict.profile.yes },
      { value: false, label: dict.profile.no },
    ];
  }
  if (meta.kind !== "enum") return null;
  return meta.options.map((value) => ({ value, label: optionLabel(dict, field, value) }));
}
