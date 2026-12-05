import type { Condition, RuleNode } from "@/lib/schemas/scheme";
import type { Facts, Outcome } from "./types";

export interface NodeResult {
  outcome: Outcome;
  passed: Condition[];
  failed: Condition[];
  unknown: Condition[];
  /** Lowest confidence among the facts that made this node pass. */
  confidence: number;
}

function test(condition: Condition, actual: string | number | boolean): boolean {
  switch (condition.op) {
    case "eq":
      return actual === condition.value;
    case "neq":
      return actual !== condition.value;
    case "in":
      return condition.value.includes(actual);
    case "notIn":
      return !condition.value.includes(actual);
  }
  if (typeof actual !== "number") return false;
  switch (condition.op) {
    case "gt":
      return actual > condition.value;
    case "gte":
      return actual >= condition.value;
    case "lt":
      return actual < condition.value;
    case "lte":
      return actual <= condition.value;
    case "between":
      return actual >= condition.value[0] && actual <= condition.value[1];
  }
}

function evaluateCondition(condition: Condition, facts: Facts): NodeResult {
  const fact = facts[condition.field];
  const base = { passed: [], failed: [], unknown: [], confidence: 1 };
  if (!fact) return { ...base, outcome: "unknown", unknown: [condition] };
  return test(condition, fact.value)
    ? { ...base, outcome: "pass", passed: [condition], confidence: fact.confidence }
    : { ...base, outcome: "fail", failed: [condition] };
}

const combine = (results: NodeResult[], outcome: Outcome): NodeResult => ({
  outcome,
  passed: results.flatMap((r) => r.passed),
  failed: results.flatMap((r) => r.failed),
  unknown: results.flatMap((r) => r.unknown),
  confidence: Math.min(1, ...results.filter((r) => r.outcome === "pass").map((r) => r.confidence)),
});

/**
 * Three-valued evaluation: a missing fact is "unknown", never "fail".
 * Only the conditions that explain the outcome are reported, e.g. a passing `any`
 * does not list the alternatives that were not needed.
 */
export function evaluateRule(node: RuleNode, facts: Facts): NodeResult {
  if ("any" in node) {
    const results = node.any.map((child) => evaluateRule(child, facts));
    const passing = results.filter((r) => r.outcome === "pass");
    if (passing.length > 0) return passing.reduce((a, b) => (b.confidence > a.confidence ? b : a));
    const open = results.filter((r) => r.outcome === "unknown");
    return open.length > 0 ? { ...combine(open, "unknown"), passed: [] } : combine(results, "fail");
  }
  if ("all" in node) {
    const results = node.all.map((child) => evaluateRule(child, facts));
    const failing = results.filter((r) => r.outcome === "fail");
    if (failing.length > 0) return combine(failing, "fail");
    return combine(results, results.some((r) => r.outcome === "unknown") ? "unknown" : "pass");
  }
  return evaluateCondition(node, facts);
}
