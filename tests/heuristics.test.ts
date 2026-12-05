import { describe, expect, it } from "vitest";
import { extractHeuristically } from "@/lib/profile/heuristics";
import { mergeProfile } from "@/lib/profile/merge";
import { emptyProfile } from "@/lib/schemas/profile";

const understand = (text: string) => mergeProfile(emptyProfile(), extractHeuristically(text));

describe("offline extraction", () => {
  it.each([
    "मैं यूपी का किसान हूँ, मेरी उम्र 45 साल है, मेरे पास 2 एकड़ ज़मीन है और मेरी बेटी कॉलेज में पढ़ती है",
    "Main UP ka kisan hoon, meri umar 45 saal hai, mere paas 2 acre zameen hai aur meri beti college mein padhti hai",
    "I am a farmer from UP, I am 45 years old, I have 2 acres of land and my daughter studies in college",
  ])("understands: %s", (text) => {
    const profile = understand(text);
    expect(profile.state?.value).toBe("Uttar Pradesh");
    expect(profile.occupation?.value).toBe("farmer");
    expect(profile.age?.value).toBe(45);
    expect(profile.landHoldingAcres?.value).toBe(2);
    expect(profile.annualFamilyIncome).toBeNull();
    expect(profile.familyMembers).toEqual([
      expect.objectContaining({ relation: "daughter", gender: "female", isStudent: true, educationLevel: "undergraduate", age: null }),
    ]);
  });

  it("keeps a relative's details apart from the speaker's", () => {
    const profile = understand("My mother is a widow, she is 62 and we have a BPL card");
    expect(profile.age).toBeNull();
    expect(profile.maritalStatus).toBeNull();
    expect(profile.bplCard?.value).toBe(true);
    expect(profile.familyMembers[0]).toMatchObject({ relation: "mother", maritalStatus: "widowed", age: 62 });
  });

  it("invents nothing from unrelated text", () => {
    expect(understand("नमस्ते, आप कैसे हैं?")).toEqual(emptyProfile());
  });

  it("reads a bare answer as the answer to the question asked", () => {
    const ask = (text: string, field: "age" | "bplCard") => extractHeuristically(text, [{ subjectId: "self", field }]);
    expect(ask("45", "age").age?.value).toBe(45);
    expect(ask("हाँ", "bplCard").bplCard?.value).toBe(true);
    expect(ask("nahi", "bplCard").bplCard?.value).toBe(false);
  });

  it("applies an answer about a relative to that relative only", () => {
    const first = understand("meri beti college mein padhti hai");
    const answer = extractHeuristically("20 saal", [{ subjectId: "m1", field: "age" }]);
    const profile = mergeProfile(first, answer);
    expect(profile.age).toBeNull();
    expect(profile.familyMembers).toEqual([expect.objectContaining({ id: "m1", relation: "daughter", age: 20 })]);
  });
});
