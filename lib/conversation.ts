import { ApiError, extractProfile, fetchExplanations, fetchFollowups, fetchMatches } from "@/lib/api-client";
import type { ProfileFieldName } from "@/lib/domain/fields";
import { isMemberField } from "@/lib/domain/fields";
import type { Relation } from "@/lib/domain/options";
import { RELATION_GENDER } from "@/lib/domain/options";
import { fallbackQuestion } from "@/lib/i18n/describe";
import { fmt, getDictionary, templateLanguage } from "@/lib/i18n/dictionary";
import type { Language } from "@/lib/i18n/languages";
import { isPromising } from "@/lib/matcher/match";
import { missingKey } from "@/lib/matcher/missing";
import type { MissingField, SchemeMatch } from "@/lib/matcher/types";
import { setMemberField, setProfileField } from "@/lib/profile/merge";
import { readIntent } from "@/lib/questions/commands";
import { redact } from "@/lib/redaction";
import { MAX_TRANSCRIPT_CHARS, type FollowupQuestion } from "@/lib/schemas/api";
import type { FamilyMember, Profile } from "@/lib/schemas/profile";
import { newId, resetSession, useApp, type Message, type Segment } from "./store";
import { cancelListening, speak, startListening, stopListening, stopSpeaking } from "./voice";

/**
 * The conversation has two phases. While "collecting", the server's plan (lib/questions/plan.ts)
 * says whether to ask something. Once the phase is "results" nothing here asks a question again:
 * new messages and edits only re-run the matching.
 */

const get = useApp.getState;
const set = useApp.setState;

let turn: AbortController | null = null;
let refresh: AbortController | null = null;

/** Runs one exchange with the server. A newer turn or "clear" silently replaces an older one. */
async function runTurn(work: (signal: AbortSignal) => Promise<void>): Promise<void> {
  turn?.abort();
  refresh?.abort();
  const controller = new AbortController();
  turn = controller;
  stopSpeaking();
  set({ activity: "processing", error: null });
  try {
    await work(controller.signal);
  } catch (error) {
    if (controller.signal.aborted) return;
    const code = error instanceof ApiError ? error.code : "INTERNAL";
    set({ error: { code, retry: () => void runTurn(work) } });
  } finally {
    if (turn === controller) {
      turn = null;
      set({ activity: "idle" });
    }
  }
}

function addMessage(message: Message): void {
  set((s) => ({ messages: [...s.messages, message] }));
}

function say(segments: Segment[], extra: { notice?: string | null; spoken?: Segment[] } = {}): void {
  const id = newId("a");
  addMessage({ id, role: "assistant", segments, notice: extra.notice ?? null });
  if (get().voiceMode) void speak(id, extra.spoken ?? segments);
}

function rematch(signal: AbortSignal) {
  const { profile, phase, asked, declined, familyMentioned, language } = get();
  return fetchMatches({ profile, phase, asked, declined, familyMentioned }, language, signal);
}

/** "I found 8 schemes. You may be eligible for 3 of them." */
export function summaryText(matches: readonly SchemeMatch[], language: Language): string {
  const { chat } = getDictionary(language);
  const total = matches.filter((m) => m.status !== "not_eligible").length;
  const likely = matches.filter(isPromising).length;
  if (total === 0) return chat.summaryNone;
  if (likely === 0) return fmt(chat.summaryNoneLikely, { total });
  return total === 1 ? chat.summaryOne : fmt(chat.summarySome, { total, likely });
}

interface Reply {
  understood: boolean;
  notice: string | null;
}

/** Matches the profile, then does what the plan says: ask at most two questions, or show results. */
async function advance(signal: AbortSignal, { understood, notice }: Reply): Promise<void> {
  const { matches, plan, refine } = await rematch(signal);
  if (signal.aborted) return;
  const { language, profile, phase } = get();
  const own = templateLanguage(language);
  const { chat } = getDictionary(own);
  const line = (text: string): Segment => ({ text, language: own });

  if (plan.action === "ask" && phase === "collecting") {
    const { questions } = await fetchFollowups(profile, plan.questions, language, signal);
    if (signal.aborted) return;
    set((s) => ({ matches, refine, questions, asked: [...new Set([...s.asked, ...questions.map(missingKey)])] }));
    // The questions are drawn separately with answer buttons, but spoken with the reply.
    const intro = line(understood ? chat.askMore : chat.nothingUnderstood);
    say([intro], { notice, spoken: [intro, ...questions] });
    return;
  }

  // Small screens move to the schemes only the first time, not after every later message.
  set({ matches, refine, questions: [], phase: "results", ...(phase === "collecting" ? { view: "schemes" } : {}) });
  say([line(phase === "results" && !understood ? chat.nothingNew : summaryText(matches, own))], { notice });
}

/** Handles anything the person says or types. */
export function submitText(raw: string): void {
  const { text, kinds } = redact(raw.slice(0, MAX_TRANSCRIPT_CHARS));
  if (!text) return;
  cancelListening();
  addMessage({ id: newId("u"), role: "user", text });
  const notice = kinds.length > 0 ? getDictionary(get().language).chat.redacted : null;

  const intent = readIntent(text);
  const pending = get().questions;
  if (intent.mentionsFamily) set({ familyMentioned: true });
  if (intent.dontKnow) set((s) => ({ declined: [...new Set([...s.declined, ...pending.map(missingKey)])] }));

  void runTurn(async (signal) => {
    let understood = true;
    if (intent.hasFacts) {
      const { profile, language } = get();
      const result = await extractProfile(
        {
          transcript: text,
          language,
          existingProfile: profile,
          asked: pending.map(({ subjectId, field }) => ({ subjectId, field })),
        },
        signal,
      );
      if (signal.aborted) return;
      understood = result.understood;
      set({ profile: result.profile, degraded: result.degraded, explanations: {} });
    }
    // Whatever was not answered counts as asked, so it does not come back.
    set({ questions: [] });
    if (intent.showResults && get().phase === "collecting") set({ phase: "results", view: "schemes" });
    await advance(signal, { understood: understood || intent.showResults, notice });
  });
}

/** One control for every microphone button and the keyboard shortcut. */
export function toggleMic(): void {
  const { activity, speakingId } = get();
  if (activity === "listening") stopListening();
  else if (speakingId !== null) stopSpeaking();
  else if (activity === "idle") {
    // The live transcript is in the conversation.
    set({ view: "talk" });
    startListening(submitText);
  }
}

/** The "Show schemes now" button. */
export function showSchemesNow(): void {
  cancelListening();
  set({ phase: "results", questions: [], view: "schemes" });
  void runTurn((signal) => advance(signal, { understood: true, notice: null }));
}

/** Re-matches in the background after an edit, without adding to the conversation. */
async function refreshMatches(): Promise<void> {
  refresh?.abort();
  const controller = new AbortController();
  refresh = controller;
  try {
    const { matches, refine } = await rematch(controller.signal);
    if (!controller.signal.aborted) set({ matches, refine });
  } catch (error) {
    if (controller.signal.aborted) return;
    set({
      error: { code: error instanceof ApiError ? error.code : "INTERNAL", retry: () => void refreshMatches() },
    });
  }
}

/**
 * Removes questions that were dealt with. While collecting, the conversation moves on once none
 * is left; with results on screen only the matching is repeated. The details and question
 * controls are disabled while a reply is being prepared, so an edit never competes with one.
 */
function settle(isDone: (question: FollowupQuestion) => boolean): void {
  const { questions, phase } = get();
  const left = questions.filter((q) => !isDone(q));
  set({ questions: left });
  if (phase === "collecting" && questions.length > 0 && left.length === 0) {
    void runTurn((signal) => advance(signal, { understood: true, notice: null }));
  } else {
    void refreshMatches();
  }
}

function updateProfile(profile: Profile): void {
  set({ profile, explanations: {}, error: null });
}

const sameQuestion = (a: FollowupQuestion) => (b: FollowupQuestion) => missingKey(a) === missingKey(b);

/** An answer given with a button or field goes straight into the profile; no LLM is involved. */
export function answerQuestion(question: FollowupQuestion, value: string | number | boolean, label: string): void {
  const { profile, phase } = get();
  if (question.field === "familyMembers") return;
  stopSpeaking();
  if (phase === "collecting") addMessage({ id: newId("u"), role: "user", text: label });
  updateProfile(
    question.subjectId !== "self" && isMemberField(question.field)
      ? setMemberField(profile, question.subjectId, { [question.field]: value })
      : setProfileField(profile, question.field, value),
  );
  settle(sameQuestion(question));
}

/** "Don't know / skip": counts as an answer. */
export function declineQuestion(question: FollowupQuestion): void {
  stopSpeaking();
  set((s) => ({ declined: [...new Set([...s.declined, missingKey(question)])] }));
  settle(sameQuestion(question));
}

/** Opens one "Refine your results" question, or closes it when it is tapped again. */
export function toggleRefineQuestion(item: MissingField): void {
  const { phase, questions, language } = get();
  if (phase !== "results") return;
  const isOpen = questions.some((q) => missingKey(q) === missingKey(item));
  const own = templateLanguage(language);
  set({ questions: isOpen ? [] : [{ ...item, text: fallbackQuestion(getDictionary(own), item), language: own }] });
}

export function editField(name: ProfileFieldName, value: string | number | boolean | null): void {
  updateProfile(setProfileField(get().profile, name, value));
  settle((q) => q.subjectId === "self" && q.field === name);
}

export function editMember(id: string, patch: Partial<Omit<FamilyMember, "id">>): void {
  updateProfile(setMemberField(get().profile, id, patch));
  settle((q) => q.subjectId === id && q.field in patch);
}

export function addMember(relation: Relation): void {
  const { profile } = get();
  const used = profile.familyMembers.map((m) => Number(m.id.slice(1)) || 0);
  const member: FamilyMember = {
    id: `m${Math.max(0, ...used) + 1}`, relation, age: null, gender: RELATION_GENDER[relation] ?? null,
    maritalStatus: null, isStudent: null, occupation: null, educationLevel: null, disabilityPercent: null,
    isPregnantOrLactating: null, confidence: 1, sourceText: null,
  };
  updateProfile({ ...profile, familyMembers: [...profile.familyMembers, member].slice(0, 20) });
  settle((q) => q.field === "familyMembers");
}

export function removeMember(id: string): void {
  const { profile } = get();
  updateProfile({
    ...profile,
    familyMembers: profile.familyMembers.filter((m) => m.id !== id),
    contradictions: profile.contradictions.filter((c) => c.subjectId !== id),
  });
  settle((q) => q.subjectId === id);
}

export function toggleDocument(key: string): void {
  set((s) => ({
    readyDocuments: s.readyDocuments.includes(key) ? s.readyDocuments.filter((k) => k !== key) : [...s.readyDocuments, key],
  }));
}

/** Loads the plain-language explanation for one card, if it is not there yet. */
export async function explainScheme(schemeId: string): Promise<Segment | null> {
  const { profile, language, explanations, explaining } = get();
  const existing = explanations[schemeId];
  if (existing) return existing;
  if (explaining.includes(schemeId)) return null;
  set({ explaining: [...explaining, schemeId], error: null });
  try {
    const { explanations: fresh } = await fetchExplanations(profile, [schemeId], language);
    // The details or language changed while we were waiting: this text is about the old ones.
    if (get().profile !== profile || get().language !== language) return null;
    const explanation = fresh[0];
    if (!explanation) return null;
    set((s) => ({ explanations: { ...s.explanations, [schemeId]: explanation } }));
    return explanation;
  } catch (error) {
    if (get().profile === profile) {
      set({
        error: { code: error instanceof ApiError ? error.code : "INTERNAL", retry: () => void explainScheme(schemeId) },
      });
    }
    return null;
  } finally {
    set((s) => ({ explaining: s.explaining.filter((id) => id !== schemeId) }));
  }
}

export function changeLanguage(language: Language): void {
  cancelListening();
  stopSpeaking();
  const own = templateLanguage(language);
  // Explanations were written in the old language; questions on screen can be reworded at once.
  set((s) => ({
    language, explanations: {}, noVoiceFor: null, sttFallback: false, error: null,
    questions: s.questions.map((q) => ({ ...q, text: fallbackQuestion(getDictionary(own), q), language: own })),
  }));
}

export function clearEverything(): void {
  turn?.abort();
  refresh?.abort();
  turn = null;
  cancelListening();
  stopSpeaking();
  resetSession();
}
