import { describe, expect, it } from "vitest";
import { CONFLICT_CONFIDENCE, mergeProfile, setMemberField, setProfileField } from "@/lib/profile/merge";
import { toAcres, toAnnualIncome } from "@/lib/profile/normalize";
import { emptyProfile, profileSchema } from "@/lib/schemas/profile";
import { extractedMember, extraction, member, profileWith, said } from "./helpers";

describe("mergeProfile", () => {
  it("adds new facts with their confidence and source", () => {
    const merged = mergeProfile(emptyProfile(), extraction({ age: said(45, 0.9) }));
    expect(merged.age).toEqual({ value: 45, confidence: 0.9, sourceText: "said 45" });
    expect(merged.gender).toBeNull();
    expect(profileSchema.safeParse(merged).success).toBe(true);
  });

  it("never lets an unknown overwrite a known value", () => {
    const existing = profileWith({ age: 45, state: "Bihar" });
    expect(mergeProfile(existing, extraction({}))).toEqual(existing);
  });

  it("keeps the higher confidence when the same value is repeated", () => {
    const merged = mergeProfile(profileWith({ age: 45 }, [], 0.6), extraction({ age: said(45, 0.9) }));
    expect(merged.age!.confidence).toBe(0.9);
    expect(merged.contradictions).toEqual([]);
  });

  it("flags a disagreement and lowers confidence", () => {
    const merged = mergeProfile(profileWith({ age: 45 }, [], 0.9), extraction({ age: said(54, 0.95) }));
    expect(merged.age).toMatchObject({ value: 54, confidence: CONFLICT_CONFIDENCE });
    expect(merged.contradictions).toEqual([{ subjectId: "self", field: "age", statements: ["45", "54"] }]);
  });

  it("keeps the surer value in a disagreement", () => {
    const merged = mergeProfile(profileWith({ age: 45 }, [], 0.95), extraction({ age: said(54, 0.5) }));
    expect(merged.age!.value).toBe(45);
    expect(merged.contradictions).toHaveLength(1);
  });

  it("replaces without a conflict on explicit correction, and settles an open one", () => {
    const conflicted = mergeProfile(profileWith({ age: 45 }), extraction({ age: said(54) }));
    const merged = mergeProfile(conflicted, extraction({ age: said(46), corrections: ["age"] }));
    expect(merged.age).toMatchObject({ value: 46, confidence: 0.95 });
    expect(merged.contradictions).toEqual([]);
  });

  it("accepts a direct answer to a question as the new value", () => {
    const merged = mergeProfile(profileWith({ bplCard: false }), extraction({ bplCard: said(true) }), {
      answeredFields: ["bplCard"],
    });
    expect(merged.bplCard!.value).toBe(true);
    expect(merged.contradictions).toEqual([]);
  });

  it("keeps contradictions found inside one message, without choosing a value", () => {
    const merged = mergeProfile(
      emptyProfile(),
      extraction({ contradictions: [{ subjectId: "self", field: "age", statements: ["38", "60"] }] }),
    );
    expect(merged.age).toBeNull();
    expect(merged.contradictions).toHaveLength(1);
  });

  it("flags values that cannot both be true", () => {
    const merged = mergeProfile(emptyProfile(), extraction({ gender: said("male"), isPregnantOrLactating: said(true) }));
    expect(merged.contradictions.map((c) => c.field)).toEqual(["gender"]);
  });

  it("drops impossible values instead of adjusting them", () => {
    const merged = mergeProfile(emptyProfile(), extraction({ age: said(450), disabilityPercent: said(-5) }));
    expect(merged.age).toBeNull();
    expect(merged.disabilityPercent).toBeNull();
  });

  describe("income and land", () => {
    const income = (amount: number, period: "year" | "month" | "day") =>
      mergeProfile(emptyProfile(), extraction({ income: { amount, period, confidence: 0.9, sourceText: "" } })).annualFamilyIncome;
    const land = { amount: 4, unit: "bigha" as const, confidence: 0.9, sourceText: "4 bigha" };

    it("converts income to a year, but never guesses from a daily wage", () => {
      expect(income(20_000, "month")!.value).toBe(240_000);
      expect(income(200_000, "year")!.value).toBe(200_000);
      expect(income(400, "day")).toBeNull();
    });

    it("converts bigha by state, with a note and lower confidence", () => {
      const merged = mergeProfile(emptyProfile(), extraction({ land, state: said("Uttar Pradesh") }));
      expect(merged.landHoldingAcres).toMatchObject({ value: 2.5, confidence: 0.6, note: "4 bigha (Uttar Pradesh)" });
    });

    it("waits for the state, then converts", () => {
      const before = mergeProfile(emptyProfile(), extraction({ land }));
      expect(before.landHoldingAcres).toMatchObject({ value: null, raw: { amount: 4, unit: "bigha" } });
      const after = mergeProfile(before, extraction({ state: said("West Bengal") }));
      expect(after.landHoldingAcres!.value).toBe(1.32);
    });
  });

  describe("family members", () => {
    it("adds a relative and infers gender from the relation", () => {
      const { familyMembers } = mergeProfile(
        emptyProfile(),
        extraction({ familyMembers: [extractedMember({ relation: "daughter", isStudent: true })] }),
      );
      expect(familyMembers).toEqual([
        expect.objectContaining({ id: "m1", relation: "daughter", gender: "female", occupation: "student" }),
      ]);
    });

    it("updates the same person by id without losing details", () => {
      const existing = profileWith({}, [member({ relation: "daughter", isStudent: true, gender: "female" })]);
      const { familyMembers } = mergeProfile(
        existing,
        extraction({ familyMembers: [extractedMember({ relation: "daughter", existingId: "m1", age: 20 })] }),
      );
      expect(familyMembers).toHaveLength(1);
      expect(familyMembers[0]).toMatchObject({ age: 20, isStudent: true });
    });

    it("keeps two daughters of different ages apart", () => {
      const first = extraction({ familyMembers: [extractedMember({ relation: "daughter", age: 20 })] });
      const second = extraction({ familyMembers: [extractedMember({ relation: "daughter", age: 8 })] });
      const { familyMembers } = mergeProfile(mergeProfile(emptyProfile(), first), second);
      expect(familyMembers.map((m) => [m.id, m.age])).toEqual([["m1", 20], ["m2", 8]]);
    });

    it("keeps two sons from one message apart even without ages", () => {
      const son = extractedMember({ relation: "son" });
      expect(mergeProfile(emptyProfile(), extraction({ familyMembers: [son, son] })).familyMembers).toHaveLength(2);
    });
  });
});

describe("edits in the UI", () => {
  it("set a certain value, clear the conflict, and can remove a value", () => {
    const conflicted = mergeProfile(profileWith({ age: 45 }), extraction({ age: said(54) }));
    const edited = setProfileField(conflicted, "age", 50);
    expect(edited.age).toEqual({ value: 50, confidence: 1, sourceText: null });
    expect(edited.contradictions).toEqual([]);
    expect(setProfileField(edited, "age", null).age).toBeNull();
  });

  it("ignore invalid input", () => {
    const profile = profileWith({ age: 45 });
    expect(setProfileField(profile, "age", 999)).toBe(profile);
  });

  it("keep student status in step with occupation", () => {
    const profile = profileWith({}, [member({ relation: "son", isStudent: true, occupation: "student" })]);
    expect(setMemberField(profile, "m1", { occupation: "farmer" }).familyMembers[0]!.isStudent).toBe(false);
  });
});

describe("unit conversion", () => {
  it.each([
    [1, "hectare", null, 2.47],
    [40, "guntha", null, 1],
    [100, "cent", null, 1],
    [20, "katha", "Bihar", 0.63],
    [0, "bigha", null, 0],
    [2, "bigha", "Kerala", null],
  ] as const)("%d %s in %s → %s acres", (amount, unit, state, expected) => {
    expect(toAcres(amount, unit, state).acres).toBe(expected);
  });

  it("rejects negative income", () => {
    expect(toAnnualIncome(-1, "year")).toBeNull();
  });
});
