import { create } from "zustand";
import type { ErrorCode } from "@/lib/i18n/dictionary";
import { DEFAULT_LANGUAGE, type Language } from "@/lib/i18n/languages";
import type { MissingField, SchemeMatch } from "@/lib/matcher/types";
import type { ConversationPhase } from "@/lib/questions/plan";
import type { Explanation, FollowupQuestion } from "@/lib/schemas/api";
import { emptyProfile, type Profile } from "@/lib/schemas/profile";
import type { VoiceConfig } from "@/lib/server/env";

/** Which section small screens show. Wide screens show all of them. */
export type View = "talk" | "details" | "schemes";
/** What the app is doing right now; `ConversationPhase` says where the conversation stands. */
export type Activity = "idle" | "listening" | "processing";

/** A piece of text and the language a voice should read it in. */
export interface Segment {
  text: string;
  language: Language;
}

export type Message =
  | { id: string; role: "user"; text: string }
  | { id: string; role: "assistant"; segments: Segment[]; notice: string | null };

export interface AppError {
  code: ErrorCode;
  retry: (() => void) | null;
}

interface SessionData {
  messages: Message[];
  profile: Profile;
  phase: ConversationPhase;
  matches: SchemeMatch[];
  /** While collecting: the questions on screen (at most two). With results: the chip that was tapped. */
  questions: FollowupQuestion[];
  /** `missingKey` of every question the app asked by itself. Never shrinks, so nothing is asked twice. */
  asked: string[];
  /** Questions the person answered with "don't know". */
  declined: string[];
  familyMentioned: boolean;
  /** Optional "Refine your results" questions. */
  refine: MissingField[];
  /** Scheme shown in the side drawer. */
  openSchemeId: string | null;
  /** Documents ticked as ready, as "schemeId:index". */
  readyDocuments: string[];
  explanations: Record<string, Explanation>;
  explaining: string[];
  degraded: boolean;
  error: AppError | null;
  activity: Activity;
  partial: string;
}

interface AppState extends SessionData {
  config: VoiceConfig;
  language: Language;
  view: View;
  /** Id of the message or card being read aloud. */
  speakingId: string | null;
  /** Speak replies aloud only while the person is using their voice. */
  voiceMode: boolean;
  noVoiceFor: Language | null;
  sttFallback: boolean;
}

const emptySession = (): SessionData => ({
  messages: [], profile: emptyProfile(), phase: "collecting", matches: [], questions: [], asked: [], declined: [],
  familyMentioned: false, refine: [], openSchemeId: null, readyDocuments: [], explanations: {}, explaining: [],
  degraded: false, error: null, activity: "idle", partial: "",
});

/**
 * All state lives in memory only. Nothing about the person is written to localStorage,
 * cookies or the server, so closing or reloading the page also clears it.
 */
export const useApp = create<AppState>(() => ({
  ...emptySession(),
  config: { sttProvider: "browser", ttsProvider: "browser", openaiStt: false, openaiTts: false },
  language: DEFAULT_LANGUAGE,
  view: "talk",
  speakingId: null,
  voiceMode: false,
  noVoiceFor: null,
  sttFallback: false,
}));

export function resetSession(): void {
  useApp.setState({ ...emptySession(), view: "talk", voiceMode: false });
}

let counter = 0;
export const newId = (prefix: string) => `${prefix}-${++counter}`;
