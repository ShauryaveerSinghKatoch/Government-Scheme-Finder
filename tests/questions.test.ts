import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as extract } from "@/app/api/extract/route";
import { POST as followup } from "@/app/api/followup/route";
import { POST as match } from "@/app/api/match/route";
import {
  CORE_FIELDS, MAX_QUESTIONS_PER_TURN, MAX_TOTAL_QUESTIONS, NICHE_FIELDS, tierOf,
} from "@/lib/config/questions";
import {
  answerQuestion, clearEverything, declineQuestion, editField, showSchemesNow, submitText, toggleRefineQuestion,
} from "@/lib/conversation";
import { JsonSchemeRepository } from "@/lib/data/scheme-repository";
import { PROFILE_FIELDS, type ProfileFieldName } from "@/lib/domain/fields";
import { missingKey } from "@/lib/matcher";
import { setProfileField } from "@/lib/profile/merge";
import { readIntent } from "@/lib/questions/commands";
import { completeness, countAffectedSchemes, planNext, refineFields, type PlanInput } from "@/lib/questions/plan";
import { emptyProfile, type Profile } from "@/lib/schemas/profile";
import { useApp } from "@/lib/store";
import { member, profileWith, rule, scheme } from "./helpers";

const schemes = await new JsonSchemeRepository().list();

/** A complete set of core answers that makes many schemes depend on further details. */
const CORE = { state: "Uttar Pradesh", age: 45, gender: "female", occupation: "daily-wage", annualFamilyIncome: 90_000 };

const plan = (input: Partial<PlanInput>) =>
  planNext({ profile: emptyProfile(), schemes, phase: "collecting", asked: [], familyMentioned: false, ...input });

/** Plays the planner to the end; `answer` returns the new profile, or the same one for "don't know". */
function play(start: Profile, answer: (field: ProfileFieldName, profile: Profile) => Profile, familyMentioned = true) {
  let profile = start;
  const asked: string[] = [];
  for (let turns = 0; turns < 20; turns++) {
    const next = plan({ profile, asked, familyMentioned });
    if (next.action === "results") return { asked, turns, profile, reason: next.reason };
    expect(next.questions.length).toBeLessThanOrEqual(MAX_QUESTIONS_PER_TURN);
    for (const q of next.questions) {
      asked.push(missingKey(q));
      if (q.field !== "familyMembers") profile = answer(q.field, profile);
    }
  }
  throw new Error("The questions never ended");
}

describe("planNext", () => {
  it("asks for core details first, two at a time, in the configured order", () => {
    const first = plan({});
    expect(first).toMatchObject({ action: "ask" });
    expect(first.action === "ask" && first.questions.map((q) => q.field)).toEqual(["state", "age"]);
  });

  it("goes to results with a fully answered core profile, without niche questions", () => {
    const irrelevant = schemes.filter((s) => ["pmjay", "nsap-disability", "pmjjby", "pmmvy"].includes(s.id));
    expect(plan({ profile: profileWith(CORE), schemes: irrelevant })).toEqual({
      action: "results", reason: "nothing-useful-left",
    });
    // With every scheme loaded, at most secondary questions may follow.
    const { asked } = play(profileWith(CORE), (_, profile) => profile);
    expect(asked.filter((key) => tierOf(key.split(":")[1] as ProfileFieldName) !== "secondary")).toEqual([]);
  });

  it("never asks more than five questions, even if every answer is “don't know”", () => {
    const { asked, reason } = play(emptyProfile(), (_, profile) => profile);
    expect(asked).toEqual(CORE_FIELDS.map((f) => `self:${f}`));
    expect(asked).toHaveLength(MAX_TOTAL_QUESTIONS);
    expect(reason).toBe("limit-reached");
  });

  it("stays within the limits for every occupation and never repeats a field", () => {
    for (const occupation of ["farmer", "student", "street-vendor", "homemaker", "government-employee"]) {
      for (const state of ["Uttar Pradesh", "Maharashtra", "Kerala"]) {
        const { asked } = play(profileWith({ occupation, state }, [member({ relation: "daughter" })]), (field, profile) =>
          field in CORE ? setProfileField(profile, field, CORE[field as keyof typeof CORE]) : profile,
        );
        expect(asked.length).toBeLessThanOrEqual(MAX_TOTAL_QUESTIONS);
        expect(new Set(asked).size).toBe(asked.length);
        expect(asked.filter((key) => (NICHE_FIELDS as string[]).includes(key.split(":")[1]!))).toEqual([]);
      }
    }
  });

  it("lists every field outside the core and secondary tiers as niche", () => {
    expect([...NICHE_FIELDS].sort()).toEqual(
      ["bplCard", "disabilityPercent", "district", "hasBankAccount", "housingStatus", "isPregnantOrLactating",
        "maritalStatus", "minority", "rationCardType"],
    );
  });

  it("asks about farm land only when the person is a farmer", () => {
    const landSchemes = [
      scheme({ id: "land", eligibility: [rule({ field: "age", op: "gte", value: 18 }, 3), rule({ field: "landHoldingAcres", op: "gt", value: 0 }, 2)] }),
    ];
    const next = (occupation: string) => plan({ profile: profileWith({ ...CORE, occupation }), schemes: landSchemes });
    expect(next("farmer")).toMatchObject({ action: "ask", questions: [{ field: "landHoldingAcres" }] });
    expect(next("daily-wage")).toMatchObject({ action: "results" });
    expect(next("student")).toMatchObject({ action: "results" });
  });

  it("asks about education only of students and about family only once it was mentioned", () => {
    const study = [scheme({ id: "s", eligibility: [rule({ field: "age", op: "gte", value: 1 }, 3), rule({ field: "educationLevel", op: "eq", value: "undergraduate" }, 2)] })];
    expect(plan({ profile: profileWith({ ...CORE, occupation: "student" }), schemes: study })).toMatchObject({ action: "ask" });
    expect(plan({ profile: profileWith(CORE), schemes: study })).toMatchObject({ action: "results" });

    const girls = schemes.filter((s) => s.id === "sukanya-samriddhi");
    expect(plan({ profile: profileWith(CORE), schemes: girls })).toMatchObject({ action: "results" });
    expect(plan({ profile: profileWith(CORE), schemes: girls, familyMentioned: true })).toMatchObject({
      action: "ask", questions: [{ field: "familyMembers" }],
    });
  });

  it("skips a secondary question whose answer would change nothing", () => {
    const profile = profileWith(CORE);
    const unrelated = schemes.filter((s) => s.id === "pmjjby");
    expect(countAffectedSchemes("casteCategory", profile, unrelated)).toBe(0);
    expect(countAffectedSchemes("ruralUrban", profile, schemes.filter((s) => s.id === "vb-g-ram-g"))).toBe(1);
  });

  it("asks about a contradicted core detail once, then leaves it", () => {
    const profile = {
      ...profileWith(CORE), contradictions: [{ subjectId: "self", field: "age" as const, statements: ["45", "54"] }],
    };
    expect(plan({ profile })).toMatchObject({ action: "ask", questions: [{ field: "age", reason: "contradiction" }] });
    const after = plan({ profile, asked: ["self:age"], schemes: [] });
    expect(after).toMatchObject({ action: "results" });
  });

  it("never asks anything in the results phase", () => {
    expect(plan({ phase: "results" })).toEqual({ action: "results", reason: "already-shown" });
  });
});

describe("refineFields", () => {
  it("offers unknown niche details as optional chips, but not core or declined ones", () => {
    const chips = refineFields(profileWith({ age: 65, state: "Uttar Pradesh" }), schemes, []).map((c) => c.field);
    expect(chips).toContain("bplCard");
    expect(chips.some((f) => tierOf(f) === "core")).toBe(false);
    const declined = refineFields(profileWith({ age: 65, state: "Uttar Pradesh" }), schemes, ["self:bplCard"]);
    expect(declined.map((c) => c.field)).not.toContain("bplCard");
  });
});

describe("completeness", () => {
  it("counts land only for farmers", () => {
    expect(completeness(profileWith(CORE))).toEqual({ known: 5, total: 7 });
    expect(completeness(profileWith({ ...CORE, occupation: "farmer" }))).toEqual({ known: 5, total: 8 });
  });
});

describe("readIntent", () => {
  it.each([
    "bas", "Bas!", "skip", "yojana dikhao", "Ab yojanayein dikhao", "show results", "Show me the schemes now", "बस",
    "योजना दिखाओ", "मुझे योजनाएँ दिखाइए।",
  ])("shows results for: %s", (text) => {
    expect(readIntent(text)).toMatchObject({ showResults: true, hasFacts: false });
  });

  it("still reads the facts in a longer message", () => {
    expect(readIntent("Main 45 saal ka kisan hoon, yojana dikhao")).toMatchObject({ showResults: true, hasFacts: true });
  });

  it.each(["Main bas driver hoon", "मैं बस चलाता हूँ", "मेरी उम्र 45 साल है", "I run a small shop"])(
    "does not stop for: %s",
    (text) => expect(readIntent(text)).toMatchObject({ showResults: false, hasFacts: true }),
  );

  it("recognises “don't know” and mentions of family", () => {
    expect(readIntent("pata nahi")).toMatchObject({ dontKnow: true, hasFacts: false });
    expect(readIntent("मेरे दो बच्चे हैं").mentionsFamily).toBe(true);
    expect(readIntent("mere bachche school jaate hain").mentionsFamily).toBe(true);
    expect(readIntent("main kisan hoon").mentionsFamily).toBe(false);
  });
});

/** The real store and conversation code against the real route handlers, without an LLM. */
describe("a whole conversation", () => {
  const routes: Record<string, (req: Request) => Promise<Response>> = {
    "/api/extract": extract, "/api/match": match, "/api/followup": followup,
  };
  const calls: string[] = [];
  let ip = 0;

  beforeEach(() => {
    calls.length = 0;
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      calls.push(url);
      const headers = { ...(init.headers as Record<string, string>), "x-forwarded-for": `10.2.0.${++ip}` };
      return routes[url]!(new Request(`http://localhost${url}`, { ...init, headers }));
    });
    clearEverything();
    useApp.setState({ language: "en" });
  });
  afterEach(() => vi.unstubAllGlobals());

  const state = useApp.getState;
  const settled = () => vi.waitFor(() => expect(state().activity).toBe("idle"));
  const say = async (text: string) => {
    submitText(text);
    await settled();
  };
  const declineAll = async () => {
    for (const question of state().questions) declineQuestion(question);
    await settled();
  };

  it("ends in results after at most five “don't know” answers", async () => {
    await say("hello");
    let shown = 0;
    while (state().phase === "collecting") {
      expect(state().questions.length).toBeGreaterThan(0);
      shown += state().questions.length;
      expect(shown).toBeLessThanOrEqual(MAX_TOTAL_QUESTIONS);
      await declineAll();
    }
    expect(state().questions).toEqual([]);
    expect(state().asked).toHaveLength(MAX_TOTAL_QUESTIONS);
  });

  it("asks nothing more once results are shown, whatever happens next", async () => {
    await say("I am a farmer from UP, I am 45 years old, I have 2 acres of land and my daughter studies in college");
    expect(state().phase).toBe("collecting");
    showSchemesNow();
    await settled();
    expect(state()).toMatchObject({ phase: "results", questions: [] });
    expect(state().matches.length).toBeGreaterThan(0);
    expect(state().refine.length).toBeGreaterThan(0);

    const asked = state().asked;
    calls.length = 0;
    // Nothing happens by itself.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls).toEqual([]);

    // Speaking again and editing only re-run the matching.
    await say("we have a BPL card");
    expect(state().profile.bplCard?.value).toBe(true);
    editField("age", 65);
    await vi.waitFor(() => expect(state().matches.find((m) => m.scheme.id === "nsap-old-age")?.status).toBe("eligible"));
    expect(state()).toMatchObject({ phase: "results", questions: [], asked });
    expect(calls).not.toContain("/api/followup");
  });

  it("stops when the person says so, keeping the facts in the same message", async () => {
    await say("I am a farmer from UP");
    expect(state().questions.length).toBeGreaterThan(0);
    await say("yojana dikhao");
    expect(state()).toMatchObject({ phase: "results", questions: [] });
    expect(state().profile.occupation?.value).toBe("farmer");
  });

  it("asks a single refine question when its chip is tapped, then re-matches", async () => {
    await say("I am 65 years old from UP, show schemes");
    const chip = state().refine.find((c) => c.field === "bplCard")!;
    const before = state().messages.length;
    toggleRefineQuestion(chip);
    expect(state().questions.map((q) => q.field)).toEqual(["bplCard"]);
    answerQuestion(state().questions[0]!, true, "Yes");
    await vi.waitFor(() => expect(state().refine.map((c) => c.field)).not.toContain("bplCard"));
    expect(state()).toMatchObject({ phase: "results", questions: [] });
    expect(state().messages).toHaveLength(before);
  });

  it("refuses niche fields in the follow-up route", async () => {
    const res = await followup(
      new Request("http://localhost/api/followup", {
        method: "POST",
        headers: { "x-forwarded-for": "10.3.0.1" },
        body: JSON.stringify({
          profile: emptyProfile(), language: "en",
          missingFields: [{ subjectId: "self", relation: "self", field: "minority", reason: "unknown", relevance: 1 }],
        }),
      }),
    );
    expect(res.status).toBe(400);
  });
});

it("covers every profile field with a tier", () => {
  expect(PROFILE_FIELDS.map(tierOf)).not.toContain(undefined);
});
