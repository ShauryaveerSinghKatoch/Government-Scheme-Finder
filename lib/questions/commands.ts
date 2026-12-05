import { DONT_KNOW_MESSAGES, FAMILY_WORDS, SHOW_RESULTS_PATTERNS, STOP_MESSAGES } from "@/lib/config/questions";

export interface MessageIntent {
  /** "bas", "yojana dikhao", "show results", "skip" ... */
  showResults: boolean;
  /** The message is only "I don't know". */
  dontKnow: boolean;
  /** Something is left that may describe the person, so it is worth extracting. */
  hasFacts: boolean;
  mentionsFamily: boolean;
}

const FILLER = /(?<![\p{L}\p{M}])(?:please|ok(?:ay)?|now|just|mujhe|abhi|ab|bas|kripya|मुझे|अभी|अब|बस|कृपया|प्लीज़?)(?![\p{L}\p{M}])/giu;

const plain = (text: string) =>
  text.toLowerCase().replace(/’/g, "'").replace(/[^\p{L}\p{M}\p{N}' ]/gu, " ").replace(/\s+/g, " ").trim();

/** Recognises the few messages that steer the conversation, without involving the LLM. */
export function readIntent(text: string): MessageIntent {
  const message = plain(text);
  const withoutCommand = SHOW_RESULTS_PATTERNS.reduce((rest, pattern) => rest.replace(pattern, " "), message);
  const asksToShow = withoutCommand !== message;
  const stops = STOP_MESSAGES.includes(message);
  const dontKnow = DONT_KNOW_MESSAGES.includes(message);
  const leftover = asksToShow ? withoutCommand.replace(FILLER, " ").replace(/\s+/g, "") : message;
  return {
    showResults: asksToShow || stops,
    dontKnow,
    hasFacts: !stops && !dontKnow && leftover.length > 2,
    mentionsFamily: FAMILY_WORDS.test(text),
  };
}
