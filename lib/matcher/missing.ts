import type { AskableField } from "@/lib/domain/fields";
import type { Profile } from "@/lib/schemas/profile";
import type { RuleNode, Scheme } from "@/lib/schemas/scheme";
import { evaluateRule } from "./evaluate";
import { evaluateScheme, subjectsFor } from "./match";
import { BLOOD_RELATIONS } from "./subjects";
import type { Facts, MissingField } from "./types";

/** Stable key for "this question about this person". */
export const missingKey = (m: { subjectId: string; field: string }) => `${m.subjectId}:${m.field}`;

/** Leaf fields that are still unknown and could still change the outcome of `node`. */
function openFields(node: RuleNode, facts: Facts): string[] {
  if (evaluateRule(node, facts).outcome !== "unknown") return [];
  if ("any" in node) return node.any.flatMap((n) => openFields(n, facts));
  if ("all" in node) return node.all.flatMap((n) => openFields(n, facts));
  return [node.field];
}

/** Facts that describe the household are asked once, of the speaker. */
const ASK_SELF = new Set([
  "state", "district", "ruralUrban", "annualFamilyIncome", "bplCard", "rationCardType", "housingStatus", "minority",
]);
/** Not stored on a relative's record, so asking about a relative could never help. */
const SELF_ONLY = new Set(["casteCategory", "landHoldingAcres", "hasBankAccount"]);

/**
 * Every unknown detail that some open scheme depends on, the most useful first. This only ranks
 * what is unknown: whether anything is asked is decided in `lib/questions/plan.ts`.
 * `skip` holds `missingKey`s the user declined to answer.
 */
export function pickMissingFields(
  profile: Profile,
  schemes: readonly Scheme[],
  skip: ReadonlySet<string> = new Set(),
  limit = Number.POSITIVE_INFINITY,
): MissingField[] {
  const found = new Map<string, MissingField>();
  const add = (entry: MissingField) => {
    const key = missingKey(entry);
    if (skip.has(key)) return;
    const existing = found.get(key);
    if (existing) existing.relevance += entry.relevance;
    else found.set(key, entry);
  };

  for (const scheme of schemes) {
    if (scheme.beneficiary === "family" && profile.familyMembers.length === 0) {
      add({ subjectId: "self", relation: "self", field: "familyMembers", reason: "unknown", relevance: 0.5 });
    }
    for (const subject of subjectsFor(scheme, profile)) {
      const { match, results, definingTraitPassed } = evaluateScheme(scheme, subject);
      if (match.status === "not_eligible") continue;
      // Do not interrogate people about relatives a scheme is not obviously meant for.
      if (subject.id !== "self" && !definingTraitPassed) continue;

      const open = results.filter((r) => r.result.outcome === "unknown");
      const closeness = 0.2 + match.score / 100;
      for (const { rule } of open) {
        const fields = [...new Set(openFields(rule.rule, subject.facts))].filter((f) => f !== "relation");
        for (const field of fields) {
          const askSelf =
            subject.id === "self" ||
            ASK_SELF.has(field) ||
            (field === "casteCategory" && BLOOD_RELATIONS.has(subject.relation));
          if (!askSelf && SELF_ONLY.has(field)) continue;
          add({
            subjectId: askSelf ? "self" : subject.id,
            relation: askSelf ? "self" : subject.relation,
            field: field as AskableField,
            reason: "unknown",
            relevance: (closeness * rule.weight) / open.length / fields.length,
          });
        }
      }
    }
  }

  return [...found.values()]
    .sort((a, b) => b.relevance - a.relevance || missingKey(a).localeCompare(missingKey(b)))
    .slice(0, limit)
    .map((m) => ({ ...m, relevance: Math.round(m.relevance * 100) / 100 }));
}
