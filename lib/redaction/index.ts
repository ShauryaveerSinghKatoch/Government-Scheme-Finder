/**
 * Removes identifiers we never want to see (Aadhaar, bank account, phone, PAN, IFSC, UPI/e-mail)
 * from free text. Runs in the browser before anything is displayed or sent, and again on the
 * server before any text reaches the LLM. When in doubt it over-redacts: nothing this app needs
 * (age, income, land) is a 9+ digit number.
 */
export type RedactionKind = "aadhaar" | "phone" | "account" | "pan" | "ifsc" | "email";

export interface RedactionResult {
  text: string;
  kinds: RedactionKind[];
}

const PLACEHOLDER = "[removed]";

/** Digits in any script, optionally separated by spaces, dots or hyphens. Commas are left out: they mark amounts. */
const DIGIT_RUN = /\+?\p{Nd}(?:[  .\-–]{0,2}\p{Nd})*/gu;

const AADHAAR_WORDS = /aadha?ar|adhaa?r|uidai|आधार|আধার|ஆதார்|ఆధార్|આધાર|ಆಧಾರ್|ആധാർ|ਆਧਾਰ/iu;
const ACCOUNT_WORDS = /account|a\/c|khaa?ta|खाता|खाते|अकाउंट|অ্যাকাউন্ট|கணக்கு|ఖాతా|ખાતા|ಖಾತೆ|അക്കൗണ്ട്|ਖਾਤਾ/iu;
const PHONE_WORDS = /phone|mobile|whats ?app|contact|फोन|फ़ोन|मोबाइल|मोबाईल|ফোন|மொபைல்|ఫోన్|ફોન|ಫೋನ್|ഫോൺ|ਫੋਨ/iu;

const PAN = /\b[A-Z]{5}[ -]?\d{4}[ -]?[A-Z]\b/gi;
const IFSC = /\b[A-Z]{4}0[A-Z0-9]{6}\b/gi;
const EMAIL_OR_UPI = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}][\p{L}\p{N}.-]*/gu;

const SPOKEN_DIGITS = [
  "zero|shunya|shoonya|sifar|oh|शून्य|ज़ीरो|जीरो", "one|ek|एक|वन", "two|do|दो|टू|दोन", "three|teen|तीन|थ्री",
  "four|char|chaar|चार|फोर", "five|paanch|panch|पांच|पाँच|पाच|फाइव", "six|chhah|chhe|chah|cheh|छह|छः|छ|छे|सिक्स|सहा",
  "seven|saat|सात|सेवन", "eight|aath|आठ|एट", "nine|nau|नौ|नाइन|नऊ", "double|triple|डबल|ट्रिपल",
].join("|");
/** Nine or more consecutive spoken digits, e.g. "nau aath saat chhe ...". */
const SPOKEN_DIGIT_RUN = new RegExp(
  `(?<![\\p{L}\\p{M}])(?:(?:${SPOKEN_DIGITS}|\\p{Nd})(?![\\p{L}\\p{M}])[\\s,\\-]*){9,}`,
  "giu",
);

/** Code points where each script's digit zero sits. */
const DIGIT_ZEROES = [0x30, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0x660, 0x6f0];

/** Converts Indic and Arabic-Indic digits to ASCII; leaves everything else alone. */
export function toAsciiDigits(text: string): string {
  return text.replace(/\p{Nd}/gu, (char) => {
    const code = char.codePointAt(0)!;
    const zero = DIGIT_ZEROES.find((z) => code >= z && code <= z + 9);
    return zero === undefined ? char : String(code - zero);
  });
}

const KEYWORDS: [RedactionKind, RegExp][] = [
  ["aadhaar", AADHAAR_WORDS], ["phone", PHONE_WORDS], ["account", ACCOUNT_WORDS],
];

function lastIndexOf(text: string, pattern: RegExp): number {
  return [...text.matchAll(new RegExp(pattern.source, "giu"))].at(-1)?.index ?? -1;
}

/** "10,00,00,000" or "100,000,000": commas placed as in an amount, not as in dictated digits. */
const GROUPED_AMOUNT = /\p{Nd}{1,3}(?:,\p{Nd}{2,3})*,\p{Nd}{3}(?![\p{Nd},])/gu;

function isAmountList(run: string): boolean {
  return (run.replace(GROUPED_AMOUNT, "").match(/[\p{L}\p{Nd}]+/gu) ?? []).join("").length < 9 && !/\p{L}/u.test(run);
}

function classifyRun(run: string, before: string): RedactionKind | null {
  const digits = toAsciiDigits(run).replace(/\D/g, "");
  const n = digits.length;
  if (n < 8) return null;

  // The closest keyword names the number: "aadhaar 1234..., phone 9876...".
  const context = before.slice(-40);
  const [closest] = KEYWORDS.map(([kind, words]) => ({ kind, at: lastIndexOf(context, words) }))
    .filter((k) => k.at >= 0)
    .sort((a, b) => b.at - a.at);
  if (closest) return closest.kind;
  if (n < 9) return null;

  if (n === 10 && /^[6-9]/.test(digits)) return "phone";
  if (n === 11 && /^0[6-9]/.test(digits)) return "phone";
  if (n === 12 && /^91[6-9]/.test(digits) && run.startsWith("+")) return "phone";
  if (n === 12) return "aadhaar";
  return "account";
}

export function redact(input: string): RedactionResult {
  const kinds = new Set<RedactionKind>();
  const mark = (kind: RedactionKind) => {
    kinds.add(kind);
    return PLACEHOLDER;
  };

  const text = input
    .replace(EMAIL_OR_UPI, () => mark("email"))
    .replace(PAN, () => mark("pan"))
    .replace(IFSC, () => mark("ifsc"))
    .replace(DIGIT_RUN, (run: string, offset: number, whole: string) => {
      const kind = classifyRun(run, whole.slice(0, offset));
      return kind ? mark(kind) : run;
    })
    .replace(SPOKEN_DIGIT_RUN, (run: string) => (isAmountList(run) ? run : `${mark("account")} `))
    .replace(/\s{2,}/g, " ")
    .trim();
  return { text, kinds: [...kinds] };
}

/** Redacts every string inside a JSON-like value (used on client-supplied profiles). */
export function redactDeep<T>(value: T): T {
  if (typeof value === "string") return redact(value).text as T;
  if (Array.isArray(value)) return value.map(redactDeep) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactDeep(v)])) as T;
  }
  return value;
}
