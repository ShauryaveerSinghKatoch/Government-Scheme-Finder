import { describe, expect, it } from "vitest";
import { JsonSchemeRepository } from "@/lib/data/scheme-repository";
import { evaluateRule, matchSchemes, pickMissingFields, type Facts } from "@/lib/matcher";
import { emptyProfile } from "@/lib/schemas/profile";
import type { Condition, RuleNode } from "@/lib/schemas/scheme";
import { member, profileWith, rule, scheme } from "./helpers";

const facts = (values: Record<string, string | number | boolean>): Facts =>
  Object.fromEntries(Object.entries(values).map(([k, value]) => [k, { value, confidence: 1 }]));
const outcome = (node: RuleNode, values: Record<string, string | number | boolean>) =>
  evaluateRule(node, facts(values)).outcome;

const farmer: Condition = { field: "occupation", op: "eq", value: "farmer" };
const adult: Condition = { field: "age", op: "gte", value: 18 };
const bpl: Condition = { field: "bplCard", op: "eq", value: true };

describe("evaluateRule", () => {
  it.each<[Condition, number, string]>([
    [{ field: "age", op: "between", value: [18, 40] }, 18, "pass"],
    [{ field: "age", op: "between", value: [18, 40] }, 40, "pass"],
    [{ field: "age", op: "between", value: [18, 40] }, 41, "fail"],
    [{ field: "age", op: "gt", value: 18 }, 18, "fail"],
    [{ field: "age", op: "gte", value: 18 }, 18, "pass"],
    [{ field: "age", op: "lt", value: 10 }, 10, "fail"],
    [{ field: "age", op: "lte", value: 10 }, 10, "pass"],
  ])("%j with %i → %s", (condition, value, expected) => {
    expect(outcome(condition, { age: value })).toBe(expected);
  });

  it("supports eq, neq, in and notIn", () => {
    expect(outcome({ field: "bplCard", op: "eq", value: false }, { bplCard: false })).toBe("pass");
    expect(outcome({ field: "occupation", op: "neq", value: "farmer" }, { occupation: "student" })).toBe("pass");
    expect(outcome({ field: "casteCategory", op: "in", value: ["SC", "ST"] }, { casteCategory: "OBC" })).toBe("fail");
    expect(outcome({ field: "casteCategory", op: "notIn", value: ["SC", "ST"] }, { casteCategory: "OBC" })).toBe("pass");
  });

  it("treats a missing fact as unknown, never as a failure", () => {
    expect(outcome(adult, {})).toBe("unknown");
    expect(outcome({ field: "occupation", op: "neq", value: "farmer" }, {})).toBe("unknown");
  });

  it("treats zero and false as known values", () => {
    expect(outcome({ field: "landHoldingAcres", op: "gt", value: 0 }, { landHoldingAcres: 0 })).toBe("fail");
    expect(outcome(bpl, { bplCard: false })).toBe("fail");
  });

  it("combines `any` with three-valued logic", () => {
    const node: RuleNode = { any: [bpl, farmer] };
    expect(outcome(node, { bplCard: false, occupation: "farmer" })).toBe("pass");
    expect(outcome(node, { occupation: "farmer" })).toBe("pass");
    expect(outcome(node, { bplCard: false })).toBe("unknown");
    expect(outcome(node, { bplCard: false, occupation: "student" })).toBe("fail");
  });

  it("combines `all` with three-valued logic", () => {
    const node: RuleNode = { all: [adult, farmer] };
    expect(outcome(node, { age: 30, occupation: "farmer" })).toBe("pass");
    expect(outcome(node, { age: 30 })).toBe("unknown");
    expect(outcome(node, { age: 12 })).toBe("fail");
  });

  it("reports only the conditions that explain the outcome", () => {
    expect(evaluateRule({ any: [bpl, farmer] }, facts({ occupation: "farmer" }))).toMatchObject({
      passed: [farmer], unknown: [], failed: [],
    });
  });
});

describe("matchSchemes", () => {
  const pmKisan = scheme({
    id: "kisan",
    eligibility: [rule(farmer, 3), rule({ field: "landHoldingAcres", op: "gt", value: 0 }, 2)],
  });

  it("is a strong match when every rule passes", () => {
    const [match] = matchSchemes(profileWith({ occupation: "farmer", landHoldingAcres: 2 }), [pmKisan]);
    expect(match).toMatchObject({ status: "eligible", score: 100 });
    expect(match!.subjects[0]!.passed).toHaveLength(2);
  });

  it("is never a strong match on low-confidence facts", () => {
    const shaky = profileWith({ occupation: "farmer", landHoldingAcres: 2 }, [], 0.4);
    expect(matchSchemes(shaky, [pmKisan])[0]!.status).toBe("likely_eligible");
  });

  it("is never a strong match when a capping manual check remains", () => {
    const capped = scheme({ ...pmKisan, manualChecks: [{ en: "c", hi: "c", capsStatus: true }] });
    const profile = profileWith({ occupation: "farmer", landHoldingAcres: 2 });
    expect(matchSchemes(profile, [capped])[0]!.status).toBe("likely_eligible");
  });

  it("is likely when only minor facts are missing, and lists them", () => {
    const [match] = matchSchemes(profileWith({ occupation: "farmer" }), [pmKisan]);
    expect(match).toMatchObject({ status: "likely_eligible", score: 60 });
    expect(match!.subjects[0]!.unknown.map((c) => c.field)).toEqual(["landHoldingAcres"]);
  });

  it("is not eligible when any rule fails, and says which", () => {
    const [match] = matchSchemes(profileWith({ occupation: "farmer", landHoldingAcres: 0 }), [pmKisan]);
    expect(match!.status).toBe("not_eligible");
    expect(match!.subjects[0]!.failed.map((c) => c.field)).toEqual(["landHoldingAcres"]);
  });

  it("applies the state of state schemes", () => {
    const up = scheme({ ...pmKisan, id: "up", level: "state", applicableStates: ["Uttar Pradesh"] });
    const base = { occupation: "farmer", landHoldingAcres: 2 };
    expect(matchSchemes(profileWith({ ...base, state: "Uttar Pradesh" }), [up])[0]!.status).toBe("eligible");
    expect(matchSchemes(profileWith({ ...base, state: "Bihar" }), [up])[0]!.status).toBe("not_eligible");
    expect(matchSchemes(profileWith(base), [up])[0]!.status).toBe("need_more_info");
  });

  it("returns nothing for an empty profile", () => {
    expect(matchSchemes(emptyProfile(), [pmKisan])).toEqual([]);
  });

  it("ranks by status, then score", () => {
    const strong = scheme({ id: "strong", eligibility: [rule(farmer, 3)] });
    const failed = scheme({ id: "failed", eligibility: [rule(adult)] });
    const ids = matchSchemes(profileWith({ occupation: "farmer", age: 10 }), [failed, pmKisan, strong]).map((m) => m.scheme.id);
    expect(ids).toEqual(["strong", "kisan", "failed"]);
  });

  describe("family members", () => {
    const scholarship = scheme({
      id: "scholarship",
      beneficiary: "any",
      eligibility: [
        rule({ field: "occupation", op: "eq", value: "student" }, 3),
        rule({ field: "annualFamilyIncome", op: "lte", value: 250_000 }, 2),
        rule({ field: "casteCategory", op: "eq", value: "SC" }, 2),
      ],
    });
    const daughter = member({ relation: "daughter", gender: "female", isStudent: true });

    it("matches a daughter using the family's income and caste", () => {
      const profile = profileWith({ occupation: "farmer", annualFamilyIncome: 100_000, casteCategory: "SC" }, [daughter]);
      const [match] = matchSchemes(profile, [scholarship]);
      expect(match).toMatchObject({ status: "eligible" });
      // The farmer fails the student rule, so only the daughter is listed.
      expect(match!.subjects.map((s) => s.relation)).toEqual(["daughter"]);
    });

    it("does not give a spouse the speaker's caste", () => {
      const profile = profileWith({ casteCategory: "SC", annualFamilyIncome: 100_000 }, [
        member({ relation: "wife", gender: "female", isStudent: true }),
      ]);
      const wife = matchSchemes(profile, [scholarship])[0]!.subjects.find((s) => s.relation === "wife");
      expect(wife!.unknown.map((c) => c.field)).toEqual(["casteCategory"]);
    });

    it("does not give relatives the speaker's own traits", () => {
      const self = scheme({ ...pmKisan, beneficiary: "any" });
      const profile = profileWith({ occupation: "farmer", landHoldingAcres: 2 }, [member({ relation: "son", gender: "male" })]);
      expect(matchSchemes(profile, [self])[0]!.subjects.map((s) => s.subjectId)).toEqual(["self"]);
    });

    it("checks family-only schemes against the listed relations only", () => {
      const girl = scheme({
        id: "girl", beneficiary: "family", relations: ["daughter"],
        eligibility: [rule({ field: "age", op: "lt", value: 10 }, 3)],
      });
      const child = (relation: "son" | "daughter", age: number) => profileWith({ age: 35 }, [member({ relation, age })]);
      expect(matchSchemes(child("daughter", 6), [girl])[0]!.status).toBe("eligible");
      expect(matchSchemes(child("daughter", 12), [girl])).toEqual([]);
      expect(matchSchemes(child("son", 6), [girl])).toEqual([]);
    });
  });
});

describe("pickMissingFields", () => {
  const pension = scheme({ id: "pension", eligibility: [rule({ field: "age", op: "gte", value: 60 }, 3), rule(bpl, 2)] });

  it("asks for what would settle the closest schemes first", () => {
    const widow = scheme({ id: "widow", eligibility: [rule({ field: "maritalStatus", op: "eq", value: "widowed" }, 3), rule(adult), rule(bpl)] });
    const missing = pickMissingFields(profileWith({ age: 65 }), [pension, widow]);
    expect(missing[0]).toMatchObject({ field: "bplCard", subjectId: "self", reason: "unknown" });
  });

  it("does not ask about schemes that already failed", () => {
    expect(pickMissingFields(profileWith({ age: 30 }), [pension])).toEqual([]);
  });

  it("leaves out skipped questions and respects the limit", () => {
    expect(pickMissingFields(emptyProfile(), [pension], new Set(["self:age"])).map((m) => m.field)).toEqual(["bplCard"]);
    expect(pickMissingFields(emptyProfile(), [pension], new Set(), 1)).toHaveLength(1);
  });

  it("asks about a relative by id, and about household facts only once", () => {
    const study = scheme({
      id: "study", beneficiary: "family",
      eligibility: [
        rule({ field: "occupation", op: "eq", value: "student" }, 3),
        rule({ field: "educationLevel", op: "eq", value: "undergraduate" }),
        rule({ field: "annualFamilyIncome", op: "lte", value: 100 }),
      ],
    });
    const profile = profileWith({}, [member({ relation: "daughter", isStudent: true })]);
    const missing = pickMissingFields(profile, [study]);
    expect(missing).toContainEqual(expect.objectContaining({ field: "educationLevel", subjectId: "m1", relation: "daughter" }));
    expect(missing).toContainEqual(expect.objectContaining({ field: "annualFamilyIncome", subjectId: "self" }));
  });

});

describe("with the seed data", () => {
  const load = () => new JsonSchemeRepository().list();

  it("handles the example farmer from Uttar Pradesh and his daughter", async () => {
    const profile = profileWith(
      { state: "Uttar Pradesh", age: 45, gender: "male", occupation: "farmer", landHoldingAcres: 2 },
      [member({ relation: "daughter", gender: "female", isStudent: true, educationLevel: "undergraduate" })],
    );
    const schemes = await load();
    const byId = new Map(matchSchemes(profile, schemes).map((m) => [m.scheme.id, m]));

    expect(byId.get("pm-kisan")!.status).toBe("eligible");
    expect(byId.get("pm-kmy")!.status).toBe("not_eligible"); // 45 is above the entry age of 40
    expect(byId.get("pmmvy")!.status).toBe("not_eligible");
    expect(byId.get("mh-namo-shetkari")!.status).toBe("not_eligible");
    expect(byId.get("nsp-pm-usp-csss")!.subjects[0]!.relation).toBe("daughter");
  });

  it("finds pensions for a widowed mother in a BPL family", async () => {
    const profile = profileWith({ bplCard: true, state: "Uttar Pradesh" }, [
      member({ relation: "mother", gender: "female", maritalStatus: "widowed", age: 62 }),
    ]);
    const matched = matchSchemes(profile, await load()).filter((m) => m.status !== "not_eligible");
    const ids = matched.map((m) => m.scheme.id);
    expect(ids).toEqual(expect.arrayContaining(["nsap-old-age", "nsap-widow", "up-widow-pension"]));
  });
});
