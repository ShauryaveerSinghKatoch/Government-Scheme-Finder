import { describe, expect, it } from "vitest";
import { redact, redactDeep } from "@/lib/redaction";

const digitsLeft = (text: string) => text.replace(/\P{Nd}/gu, "");

describe("redact", () => {
  it.each([
    ["my aadhaar is 1234 5678 9012", "aadhaar"],
    ["आधार नंबर १२३४ ५६७८ ९०१२ है", "aadhaar"],
    ["1234-5678-9012", "aadhaar"],
    ["123456789012", "aadhaar"],
    ["call me on 98765 43210", "phone"],
    ["mera number 9876543210 hai", "phone"],
    ["+91 98765-43210", "phone"],
    ["09876543210", "phone"],
    ["98 76 54 32 10", "phone"],
    ["khata number 00123456", "account"],
    ["account 12345678901234", "account"],
    ["खाता संख्या ३४५६७८९०१२३", "account"],
  ])("removes every digit of %s", (input, kind) => {
    const result = redact(input);
    expect(digitsLeft(result.text)).toBe("");
    expect(result.text).toContain("[removed]");
    expect(result.kinds).toEqual([kind]);
  });

  it("removes digits that are spoken as words", () => {
    expect(redact("mera number nau aath saat chhah paanch char teen do ek shunya hai").text).toBe("mera number [removed] hai");
    expect(redact("नौ आठ सात छह पांच चार तीन दो एक शून्य").text).toBe("[removed]");
  });

  it("removes PAN, IFSC, UPI and e-mail addresses", () => {
    expect(redact("pan ABCDE1234F").kinds).toEqual(["pan"]);
    expect(redact("ifsc SBIN0001234").kinds).toEqual(["ifsc"]);
    expect(redact("ramesh@okaxis or r.kumar@example.com").text).toBe("[removed] or [removed]");
  });

  it.each([
    "Main UP ka kisan hoon, meri umar 45 saal hai, 2 acre zameen hai",
    "income 2,50,000 hai",
    "सालाना आय 250000 रुपये, उम्र 45",
    "hum 10,00,00,000 nahi kamate",
    "do beti hai, ek beta hai, teen bigha zameen",
    "20 hazaar mahina, 3 bachche, umar 8, 12 aur 15",
    "disability 50%",
  ])("leaves ordinary details alone: %s", (input) => {
    expect(redact(input)).toEqual({ text: input, kinds: [] });
  });

  it("handles several identifiers in one message and keeps the rest", () => {
    const { text, kinds } = redact("umar 45, aadhaar 1234 5678 9012, phone 9876543210, 2 acre");
    expect(text).toBe("umar 45, aadhaar [removed], phone [removed], 2 acre");
    expect(kinds.sort()).toEqual(["aadhaar", "phone"]);
  });

  it("is stable when applied twice", () => {
    const once = redact("aadhaar 1234 5678 9012").text;
    expect(redact(once).text).toBe(once);
  });
});

describe("redactDeep", () => {
  it("cleans nested strings and keeps other types", () => {
    expect(redactDeep({ a: [{ s: "9876543210", n: 9876543210, b: true, z: null }] })).toEqual({
      a: [{ s: "[removed]", n: 9876543210, b: true, z: null }],
    });
  });
});

describe("numbers dictated with commas", () => {
  it.each(["9, 8, 7, 6, 5, 4, 3, 2, 1, 0", "1234, 5678, 9012"])("removes %s", (input) => {
    expect(redact(input).text).toBe("[removed]");
  });
});
