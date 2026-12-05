import { describe, expect, it } from "vitest";
import raw from "@/data/schemes.json";
import { JsonSchemeRepository } from "@/lib/data/scheme-repository";
import { isFullyTranslated } from "@/lib/i18n/dictionary";
import { LANGUAGE_CODES } from "@/lib/i18n/languages";

describe("scheme data", () => {
  it("passes schema validation with unique ids", async () => {
    const schemes = await new JsonSchemeRepository().list();
    expect(schemes).toHaveLength(raw.length);
    expect(new Set(schemes.map((s) => s.id)).size).toBe(raw.length);
  });

  it("marks every rule for verification and links only to https", async () => {
    for (const scheme of await new JsonSchemeRepository().list()) {
      expect(scheme.eligibility.length, scheme.id).toBeGreaterThan(0);
      for (const rule of scheme.eligibility) {
        expect(rule.needsVerification, scheme.id).toBe(true);
        expect(rule.comment, scheme.id).not.toBe("");
      }
      if (scheme.applicationUrl) expect(new URL(scheme.applicationUrl).protocol, scheme.id).toBe("https:");
      // An empty link or an unchecked record must say what is left to do.
      if (!scheme.applicationUrl || !scheme.lastVerified) expect(scheme.todo, scheme.id).toBeTruthy();
    }
  });
});

it("has complete Hindi and English dictionaries", () => {
  expect(LANGUAGE_CODES.filter(isFullyTranslated).sort()).toEqual(["en", "hi"]);
});
