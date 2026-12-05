import { describe, expect, it, vi } from "vitest";
import { checkedText, makesPromise, numbersAreGrounded } from "@/lib/llm/guard";
import { splitForSpeech } from "@/lib/tts/chunks";
import { joinResults } from "@/lib/stt/browser";
import { MemoryRateLimiter } from "@/lib/server/rate-limit";
import { clientIp } from "@/lib/server/http";

describe("LLM text guard", () => {
  it.each([
    "You are eligible for this scheme.", "You will receive ₹6,000 a year.",
    "आप इस योजना के लिए पात्र हैं।", "आपको हर साल ₹6,000 मिलेंगे।", "पैसा ज़रूर मिलेगा।",
  ])("catches the promise in: %s", (text) => expect(makesPromise(text)).toBe(true));

  it.each([
    "You may be eligible. Please confirm at your nearest CSC.", "This scheme gives farmers ₹6,000 a year.",
    "शायद आप इस योजना के लिए पात्र हो सकते हैं।", "इस योजना में किसानों को ₹6,000 की मदद दी जाती है।",
  ])("allows: %s", (text) => expect(makesPromise(text)).toBe(false));

  it("rejects amounts that are not in the record", () => {
    const source = "₹6,000 a year in 3 instalments, cover of ₹5 lakh";
    expect(numbersAreGrounded("₹6,000 a year", source)).toBe(true);
    expect(numbersAreGrounded("₹६,०००", source)).toBe(true);
    expect(numbersAreGrounded("₹5,00,000 cover", source)).toBe(true);
    expect(numbersAreGrounded("₹8,000 a year", source)).toBe(false);
    expect(numbersAreGrounded("₹2 a year", source)).toBe(false);
  });

  it("rejects links and strips markdown", () => {
    expect(checkedText("Apply at pmkisan.gov.in", "")).toBeNull();
    expect(checkedText("**Good** for farmers", "")).toBe("Good for farmers");
  });
});

describe("speech helpers", () => {
  it("splits at sentence ends without losing text", () => {
    const text = "पहला वाक्य। दूसरा वाक्य। Amount is 1.20 lakh. Third one!";
    const chunks = splitForSpeech(text, 30);
    expect(chunks.every((c) => c.length <= 30)).toBe(true);
    expect(chunks.join(" ").replace(/\s+/g, "")).toBe(text.replace(/\s+/g, ""));
  });

  it("splits one very long word", () => {
    expect(splitForSpeech("a".repeat(25), 10)).toEqual(["a".repeat(10), "a".repeat(10), "a".repeat(5)]);
  });

  it("drops the repeats Android Chrome sends", () => {
    expect(joinResults(["main", "main kisan", "main kisan hoon"])).toBe("main kisan hoon");
    expect(joinResults(["main kisan hoon", "umar 45"])).toBe("main kisan hoon umar 45");
  });
});

describe("rate limiting", () => {
  it("blocks over the limit and opens again after the window", async () => {
    const now = vi.fn(() => 0);
    const limiter = new MemoryRateLimiter(now);
    expect((await limiter.check("a", 1, 1000)).allowed).toBe(true);
    expect(await limiter.check("a", 1, 1000)).toEqual({ allowed: false, retryAfterSeconds: 1 });
    expect((await limiter.check("b", 1, 1000)).allowed).toBe(true);
    now.mockReturnValue(1000);
    expect((await limiter.check("a", 1, 1000)).allowed).toBe(true);
  });

  it("ignores addresses a client adds to X-Forwarded-For", () => {
    const headers = new Headers({ "x-forwarded-for": "1.1.1.1, 2.2.2.2" });
    expect(clientIp(headers, 1)).toBe("2.2.2.2");
    expect(clientIp(headers, 0)).toBe("shared");
  });
});
