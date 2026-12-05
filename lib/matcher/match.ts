import type { Profile } from "@/lib/schemas/profile";
import type { EligibilityRule, Scheme } from "@/lib/schemas/scheme";
import { evaluateRule, type NodeResult } from "./evaluate";
import { memberSubject, selfSubject } from "./subjects";
import type { MatchStatus, SchemeMatch, Subject, SubjectMatch } from "./types";

/** Below this, a fact is too shaky to call a match strong. */
const STRONG_CONFIDENCE = 0.5;
/** Share of weighted rules that must pass before open questions still count as "likely". */
const LIKELY_SCORE = 60;

export const STATUS_ORDER: Record<MatchStatus, number> = {
  eligible: 0,
  likely_eligible: 1,
  need_more_info: 2,
  not_eligible: 3,
};

/** Worth looking at now: nothing fails and the important rules pass. */
export const isPromising = (match: Pick<SchemeMatch, "status">): boolean =>
  match.status === "eligible" || match.status === "likely_eligible";

/** The scheme's own rules, plus the state check for state-level schemes. */
function allRules(scheme: Scheme): EligibilityRule[] {
  if (scheme.applicableStates.length === 0) return scheme.eligibility;
  return [
    {
      rule: { field: "state", op: "in", value: scheme.applicableStates },
      weight: 2,
      needsVerification: false,
      comment: "Derived from applicableStates",
    },
    ...scheme.eligibility,
  ];
}

export interface Evaluation {
  match: SubjectMatch;
  results: { rule: EligibilityRule; result: NodeResult }[];
  /** True when a defining trait of the audience (weight 3) is known to hold. */
  definingTraitPassed: boolean;
}

export function evaluateScheme(scheme: Scheme, subject: Subject): Evaluation {
  const results = allRules(scheme).map((rule) => ({ rule, result: evaluateRule(rule.rule, subject.facts) }));
  const total = results.reduce((sum, r) => sum + r.rule.weight, 0);
  const passing = results.filter((r) => r.result.outcome === "pass");
  const score = Math.round((passing.reduce((sum, r) => sum + r.rule.weight, 0) / total) * 100);

  let status: MatchStatus;
  if (results.some((r) => r.result.outcome === "fail")) {
    status = "not_eligible";
  } else if (passing.length === results.length) {
    const solid = results.every((r) => r.result.confidence >= STRONG_CONFIDENCE);
    const capped = scheme.manualChecks.some((check) => check.capsStatus);
    status = solid && !capped ? "eligible" : "likely_eligible";
  } else {
    // An unknown defining trait always needs an answer first, however many minor rules pass.
    const traitOpen = results.some((r) => r.rule.weight === 3 && r.result.outcome === "unknown");
    // Until we know the state, a state scheme is as likely to be another state's.
    const stateOpen = scheme.applicableStates.length > 0 && !subject.facts.state;
    status = !traitOpen && !stateOpen && score >= LIKELY_SCORE ? "likely_eligible" : "need_more_info";
  }

  return {
    match: {
      subjectId: subject.id,
      relation: subject.relation,
      status,
      score,
      passed: results.flatMap((r) => (r.result.outcome === "pass" ? r.result.passed : [])),
      failed: results.flatMap((r) => (r.result.outcome === "fail" ? r.result.failed : [])),
      unknown: results.flatMap((r) => (r.result.outcome === "unknown" ? r.result.unknown : [])),
    },
    results,
    definingTraitPassed: passing.some((r) => r.rule.weight === 3),
  };
}

/** The people a scheme should be checked against. */
export function subjectsFor(scheme: Scheme, profile: Profile): Subject[] {
  const family = () =>
    profile.familyMembers
      .filter((m) => !scheme.relations || scheme.relations.includes(m.relation))
      .map((m) => memberSubject(m, profile));
  switch (scheme.beneficiary) {
    case "self":
    case "household":
      return [selfSubject(profile)];
    case "family":
      return family();
    case "any":
      return [selfSubject(profile), ...family()];
  }
}

/**
 * Scores every scheme for the speaker and their relatives and ranks the result.
 * Pure and deterministic. Schemes about which nothing relevant is known are left out,
 * so an empty profile yields an empty list rather than "everything might apply".
 */
export function matchSchemes(profile: Profile, schemes: readonly Scheme[]): SchemeMatch[] {
  const matches: SchemeMatch[] = [];

  for (const scheme of schemes) {
    const subjects = subjectsFor(scheme, profile)
      .map((subject) => evaluateScheme(scheme, subject))
      .filter(({ match, definingTraitPassed }) => {
        // Shown with what it depends on, as long as something we know speaks for it. For relatives
        // that has to be the defining trait, or every relative would appear under every scheme.
        if (match.status === "need_more_info") return match.subjectId === "self" ? match.score > 0 : definingTraitPassed;
        // Failures are only worth explaining to the speaker, not for each relative.
        if (match.status === "not_eligible") return match.subjectId === "self";
        return true;
      })
      .map(({ match }) => match)
      .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.score - a.score);

    const best = subjects[0];
    if (!best) continue;
    matches.push({
      scheme,
      status: best.status,
      score: best.score,
      subjects: best.status === "not_eligible" ? [best] : subjects.filter((s) => s.status !== "not_eligible"),
    });
  }

  return matches.sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      b.score - a.score ||
      // More satisfied conditions is stronger evidence than few.
      b.subjects[0]!.passed.length - a.subjects[0]!.passed.length ||
      a.scheme.id.localeCompare(b.scheme.id),
  );
}
