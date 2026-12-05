import { beforeEach, describe, expect, it, vi } from "vitest";

const create = vi.hoisted(() => vi.fn());
const transcribe = vi.hoisted(() => vi.fn());
vi.mock("openai", async (original) => {
  const actual = await original<typeof import("openai")>();
  class FakeOpenAI {
    chat = { completions: { create } };
    audio = { transcriptions: { create: transcribe } };
  }
  return { ...actual, default: FakeOpenAI };
});

import { BadRequestError } from "openai";
import { POST as explain } from "@/app/api/explain/route";
import { POST as extract } from "@/app/api/extract/route";
import { POST as match } from "@/app/api/match/route";
import { POST as stt } from "@/app/api/stt/route";
import { emptyExtraction } from "@/lib/schemas/extraction";
import { profileWith } from "./helpers";

let ip = 0;
function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api", {
    method: "POST",
    headers: { host: "localhost", "content-type": "application/json", "x-forwarded-for": `10.0.0.${++ip}`, "x-app-language": "en", ...headers },
    body: JSON.stringify(body),
  });
}
const completion = (value: unknown) => ({
  choices: [{ finish_reason: "stop", message: { content: JSON.stringify(value), refusal: null } }],
});

beforeEach(() => {
  create.mockReset();
  transcribe.mockReset();
  vi.stubEnv("OPENAI_API_KEY", "test");
  vi.stubEnv("OPENAI_MODEL", "test-model");
  vi.stubEnv("OPENAI_STT_MODEL", "gpt-transcribe");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("/api/extract", () => {
  it("never sends private numbers to the model", async () => {
    create.mockResolvedValue(completion({ ...emptyExtraction(), age: { value: 45, confidence: 0.9, sourceText: "45" } }));
    const res = await extract(post({ transcript: "umar 45, aadhaar 1234 5678 9012, phone 9876543210", language: "hi" }));
    expect(res.status).toBe(200);
    const sent = JSON.stringify(create.mock.calls[0]![0].messages.at(-1));
    expect(sent).toContain("[removed]");
    expect(sent).not.toMatch(/5678|98765/);
    expect(await res.json()).toMatchObject({ degraded: false, understood: true, profile: { age: { value: 45 } } });
  });

  it.each([
    ["is not valid JSON", { choices: [{ finish_reason: "stop", message: { content: "{oops" } }] }],
    ["does not fit the schema", completion({ age: "old" })],
    ["is cut off", { choices: [{ finish_reason: "length", message: { content: "{}" } }] }],
  ])("falls back to rules when the model's answer %s", async (_, answer) => {
    create.mockResolvedValue(answer);
    const body = await (await extract(post({ transcript: "Main UP ka kisan hoon", language: "hi" }))).json();
    expect(body).toMatchObject({ degraded: true, profile: { occupation: { value: "farmer" } } });
  });

  it("works without an API key", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    const res = await extract(post({ transcript: "I am a farmer from UP", language: "en" }));
    expect(await res.json()).toMatchObject({ degraded: true, profile: { state: { value: "Uttar Pradesh" } } });
    expect(create).not.toHaveBeenCalled();
  });

  it("retries without temperature when the model rejects it", async () => {
    const error = new BadRequestError(400, { param: "temperature", message: "unsupported" }, "unsupported", new Headers());
    create.mockRejectedValueOnce(error).mockResolvedValue(completion(emptyExtraction()));
    vi.stubEnv("OPENAI_MODEL", "no-temperature");
    const res = await extract(post({ transcript: "hello", language: "en" }));
    expect(await res.json()).toMatchObject({ degraded: false });
    expect(create.mock.calls.map(([p]) => "temperature" in p)).toEqual([true, false]);
  });
});

describe("/api/explain", () => {
  const request = () =>
    post({ profile: profileWith({ occupation: "farmer", landHoldingAcres: 2 }), schemeIds: ["pm-kisan"], language: "en" });
  const answer = (text: string) => completion({ explanations: [{ schemeId: "pm-kisan", text }] });

  it("keeps grounded text and replaces promises and invented amounts", async () => {
    create.mockResolvedValue(answer("This scheme supports farmer families. Please confirm at your nearest CSC."));
    expect((await (await explain(request())).json()).explanations[0].source).toBe("llm");
    for (const bad of ["You will receive money.", "It pays ₹9,999 a year."]) {
      create.mockResolvedValue(answer(bad));
      const body = await (await explain(request())).json();
      expect(body.explanations[0].source).toBe("template");
      expect(JSON.stringify(body)).not.toContain(bad);
    }
  });
});

describe("/api/stt", () => {
  const upload = (bytes: Uint8Array<ArrayBuffer>, seconds = "3") => {
    const form = new FormData();
    form.set("audio", new File([bytes], "a.webm", { type: "audio/webm" }));
    form.set("language", "hi");
    form.set("durationSeconds", seconds);
    return new Request("http://localhost/api/stt", { method: "POST", body: form, headers: { "x-forwarded-for": `10.1.0.${++ip}` } });
  };
  const webm = new Uint8Array(2000);
  webm.set([0x1a, 0x45, 0xdf, 0xa3]);

  it("transcribes and redacts", async () => {
    transcribe.mockResolvedValue({ text: "mera number 9876543210 hai" });
    expect(await (await stt(upload(webm))).json()).toEqual({ transcript: "mera number [removed] hai" });
  });

  it("rejects unknown formats, empty, long and large recordings before calling OpenAI", async () => {
    expect((await (await stt(upload(new Uint8Array(2000)))).json()).error.code).toBe("AUDIO_UNSUPPORTED");
    expect((await (await stt(upload(new Uint8Array(10)))).json()).error.code).toBe("AUDIO_EMPTY");
    expect((await (await stt(upload(webm, "90"))).json()).error.code).toBe("AUDIO_TOO_LARGE");
    expect((await (await stt(upload(new Uint8Array(3 * 1024 * 1024)))).json()).error.code).toBe("AUDIO_TOO_LARGE");
    expect(transcribe).not.toHaveBeenCalled();
  });
});

describe("every route", () => {
  it("rejects invalid input with a localized message", async () => {
    const res = await match(post({ profile: { age: "x" } }, { "x-app-language": "hi" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error.message).toMatch(/\p{Script=Devanagari}/u);
  });

  it("rejects requests from other sites", async () => {
    expect((await match(post({}, { origin: "https://evil.example" }))).status).toBe(403);
  });

  it("rate limits one address", async () => {
    const statuses = [];
    for (let i = 0; i < 21; i++) {
      statuses.push((await explain(post({}, { "x-forwarded-for": "9.9.9.9" }))).status);
    }
    expect(statuses.slice(0, 20).every((s) => s === 400)).toBe(true);
    expect(statuses[20]).toBe(429);
  });
});
