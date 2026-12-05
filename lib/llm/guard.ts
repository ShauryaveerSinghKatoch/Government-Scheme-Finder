import { toAsciiDigits } from "@/lib/redaction";

/**
 * Deterministic checks on LLM text before it is shown or spoken. Prompts ask for this behaviour;
 * these checks make sure of it. Text that fails is replaced by a template.
 */

/** Statements that the person is definitely eligible or will definitely receive something. */
const PROMISES: RegExp[] = [
  /\byou(?:'re| are) (?:definitely |fully |also )?(?:eligible|entitled|qualified)\b/i,
  /\byou (?:definitely |do )?qualify\b/i,
  /\byou(?:'ll| will) (?:definitely |surely |certainly )?(?:get|receive|be given)\b/i,
  /\byou are guaranteed\b/i,
  /आप (?:इस(?:के|में)?(?: योजना)?(?: के)?(?: लिए)? )?(?:पूरी तरह )?(?:पात्र|योग्य|हकदार|हक़दार) (?:हैं|है|हो(?!\s*सक))/,
  /(?:ज़रूर|जरूर|पक्का|निश्चित रूप से|अवश्य) (?:ही )?मिले(?:गा|गी|ंगे)/,
  /आप(?:को|की|के)\s(?:[^।.?!]{0,60})\sमिले(?:गा|गी|ंगे)/,
  /तुम्ही [^।.?!]{0,30}पात्र आहात/,
  /আপনি [^।.?!]{0,30}যোগ্য(?:\s*[।.!]|$)/,
  /நீங்கள் [^.?!]{0,30}தகுதி(?:யுடையவர்|யானவர்| பெற்றவர்)/,
  /మీరు [^.?!]{0,30}అర్హులు/,
  /તમે [^.?!]{0,30}(?:પાત્ર|લાયક) છો/,
  /ನೀವು [^.?!]{0,30}ಅರ್ಹರು/,
  /നിങ്ങൾ [^.?!]{0,30}(?:അർഹരാണ്|യോഗ്യരാണ്)/,
  /ਤੁਸੀਂ [^।.?!]{0,30}(?:ਯੋਗ|ਪਾਤਰ|ਹੱਕਦਾਰ) ਹੋ/,
];

export function makesPromise(text: string): boolean {
  return PROMISES.some((p) => p.test(text));
}

const NUMBER = /(₹|rs\.?|रु\.?|रुपये)?\s*(\d[\d,]*(?:\.\d+)?)/gi;

function numbersIn(text: string): { value: number; money: boolean }[] {
  return [...toAsciiDigits(text).matchAll(NUMBER)].map((m) => ({
    value: Number(m[2]!.replace(/,/g, "")),
    money: Boolean(m[1]),
  }));
}

/** True when every number in `text` also occurs in `source`, allowing for lakh/thousand notation. */
export function numbersAreGrounded(text: string, source: string): boolean {
  const known = new Set(numbersIn(source).map((n) => n.value));
  const scales = [1, 1_000, 100_000, 10_000_000];
  return numbersIn(text).every(
    ({ value, money }) =>
      // Small counts such as "2 schemes" are harmless.
      (!money && value <= 3) || scales.some((s) => known.has(value * s) || known.has(value / s)),
  );
}

const URL_LIKE = /https?:\/\/|www\.|\b[a-z0-9-]+\.(?:gov|nic|com|org|in)\b/i;

/** Plain text that is safe to read aloud, or null when the model broke a rule. */
export function checkedText(text: string, source: string): string | null {
  const clean = text.replace(/[*_#`]/g, "").replace(/\s+/g, " ").trim();
  if (!clean || clean.length > 900) return null;
  if (makesPromise(clean) || URL_LIKE.test(clean) || !numbersAreGrounded(clean, source)) return null;
  return clean;
}
