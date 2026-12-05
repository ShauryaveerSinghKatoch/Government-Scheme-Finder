import { FIELD_META, isMemberField, type AskableField } from "@/lib/domain/fields";
import type { IncomePeriod, LandUnit, Occupation, Relation } from "@/lib/domain/options";
import { RELATION_GENDER } from "@/lib/domain/options";
import { STATE_ALIASES, STATE_LABELS_HI, STATES, type StateName } from "@/lib/domain/states";
import { toAsciiDigits } from "@/lib/redaction";
import { emptyExtraction, type ExtractedMember, type Extraction } from "@/lib/schemas/extraction";

/**
 * Rule-based extractor for Hindi, Hinglish and English. It keeps the app usable when the LLM is
 * down or not configured. It understands far less than the LLM, reports lower confidence, and the
 * UI tells the user to check the details.
 */

const CONFIDENCE = 0.7;
const IMPLIED = 0.55;

/** `\b` does not work next to Devanagari, so word edges are spelled out. */
const word = (alternatives: string) => new RegExp(`(?<![\\p{L}\\p{M}])(?:${alternatives})(?![\\p{L}\\p{M}])`, "iu");

const NUMBER_WORDS: Record<string, number> = {
  "ek|एक|one": 1, "dedh|डेढ़|डेढ": 1.5, "do|दो|two": 2, "dhai|ढाई|adhai": 2.5, "teen|तीन|three": 3,
  "char|chaar|चार|four": 4, "paanch|panch|पांच|पाँच|five": 5, "chhah|chhe|che|छह|छः|six": 6, "saat|सात|seven": 7,
  "aath|आठ|eight": 8, "nau|नौ|nine": 9, "das|दस|ten": 10, "pandrah|पंद्रह|fifteen": 15, "bees|बीस|twenty": 20,
  "pachees|पच्चीस": 25, "tees|तीस|thirty": 30, "chalees|चालीस|forty": 40, "pachaas|pachas|पचास|fifty": 50,
  "saath|साठ|sixty": 60, "sattar|सत्तर|seventy": 70, "assi|अस्सी|eighty": 80,
};
const SCALES: [string, number][] = [
  ["hazaar|hazar|hajar|hajaar|thousand|हज़ार|हजार|k", 1_000],
  ["lakhs?|lacs?|लाख", 100_000],
  ["crores?|karod|करोड़|करोड", 10_000_000],
];
const NUMBER = "(\\d+(?:\\.\\d+)?)";

function normalizeNumbers(text: string): string {
  let out = toAsciiDigits(text).replace(/(\d),(?=\d)/g, "$1");
  // A number word counts only before a unit, so that "do" or "saath" elsewhere is left alone.
  const unit =
    "hazaar|hazar|hajar|thousand|हज़ार|हजार|lakhs?|lacs?|लाख|crores?|karod|करोड़|saal|sal|years?|साल|वर्ष|" +
    "acres?|ekad|ekar|एकड़|एकड|bigha|beegha|बीघा|बीघे|hectares?|हेक्टेयर|percent|pratishat|प्रतिशत|फीसदी";
  for (const [words, value] of Object.entries(NUMBER_WORDS)) {
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{M}])(?:${words})(?=\\s+(?:${unit})(?![\\p{L}\\p{M}]))`, "giu"), String(value));
  }
  for (const [words, scale] of SCALES) {
    out = out.replace(new RegExp(`${NUMBER}\\s*(?:${words})(?![\\p{L}\\p{M}])`, "giu"), (_, n: string) =>
      String(Math.round(Number(n) * scale)),
    );
  }
  return out;
}

const RELATION_WORDS: [Relation, RegExp][] = [
  ["mother-in-law", word("saas|सास|mother[- ]in[- ]law")],
  ["father-in-law", word("sasur|ससुर|father[- ]in[- ]law")],
  ["daughter-in-law", word("bahu|बहू|daughter[- ]in[- ]law")],
  ["son-in-law", word("damaad|damad|दामाद|son[- ]in[- ]law")],
  ["granddaughter", word("poti|natin|पोती|नातिन|granddaughter")],
  ["grandson", word("pota|nati|पोता|नाती|grandson")],
  ["daughter", word("beti|bitiya|ladki|बेटी|बिटिया|लड़की|daughter")],
  ["son", word("beta|bete|ladka|बेटा|बेटे|लड़का|son")],
  ["wife", word("patni|biwi|bivi|पत्नी|बीवी|wife")],
  ["husband", word("pati|पति|husband")],
  ["mother", word("maa|mummy|mata ji|माँ|मां|माता|mother|mom")],
  ["father", word("papa|pita|pitaji|पिता|पिताजी|पापा|father|dad")],
  ["sister", word("behan|bahan|बहन|sister")],
  ["brother", word("bhai|भाई|brother")],
];

const OCCUPATION_WORDS: [Occupation, RegExp][] = [
  ["agricultural-labourer", word("khet ma[zj]door|खेत मज़दूर|खेत मजदूर|farm labou?rer")],
  ["farmer", word("kisan|kisaan|kheti|किसान|खेती|farmer|farming")],
  ["street-vendor", word("thela|thele|rehdi|redi|ठेला|ठेले|रेहड़ी|street vendor|hawker|on a cart")],
  ["daily-wage", word("ma[zj]door|ma[zj]doori|dihadi|dihaadi|मज़दूर|मजदूर|मज़दूरी|मजदूरी|दिहाड़ी|labou?rer|daily wage")],
  ["artisan", word("karigar|kaarigar|darzi|badhai|kumhar|lohar|mochi|कारीगर|दर्ज़ी|दर्जी|बढ़ई|कुम्हार|लोहार|मोची|artisan|tailor|carpenter|potter|blacksmith|weaver|cobbler")],
  ["government-employee", word("sarkari naukri|सरकारी नौकरी|government (?:job|employee)")],
  ["self-employed", word("dukaan|dukan|दुकान|apna business|vyapar|व्यापार|shop|own business|self[- ]employed")],
  ["homemaker", word("housewife|homemaker|grihini|गृहिणी|ghar sambhalti")],
  ["unemployed", word("berozgar|berojgar|बेरोज़गार|बेरोजगार|unemployed|jobless")],
  ["student", word("student|chhatra|chatra|छात्र|छात्रा|vidyarthi|विद्यार्थी|padhti|padhta|padh raha|padh rahi|पढ़ती|पढ़ता|पढ़ रहा|पढ़ रही|studies|studying")],
  ["salaried", word("naukri|नौकरी|salaried|private job")],
];

const LAND_WORDS: [LandUnit, string][] = [
  ["acre", "acres?|ekad|ekar|एकड़|एकड"],
  ["hectare", "hectares?|हेक्टेयर"],
  ["bigha", "bigha|beegha|bighe|बीघा|बीघे"],
  ["biswa", "biswa|बिस्वा"],
  ["katha", "kath?tha|katha|कट्ठा"],
  ["guntha", "guntha|gunta|गुंठा|गुंठे"],
  ["kanal", "kanal|कनाल"],
  ["marla", "marla|मरला"],
  ["cent", "cents?"],
];

const CITIES: Record<string, StateName> = {
  "pune|पुणे": "Maharashtra", "mumbai|मुंबई": "Maharashtra", "nagpur|नागपुर": "Maharashtra", "nashik|नासिक": "Maharashtra",
  "lucknow|लखनऊ": "Uttar Pradesh", "kanpur|कानपुर": "Uttar Pradesh", "varanasi|banaras|वाराणसी|बनारस": "Uttar Pradesh",
  "patna|पटना": "Bihar", "jaipur|जयपुर": "Rajasthan", "bhopal|भोपाल": "Madhya Pradesh", "indore|इंदौर": "Madhya Pradesh",
  "ahmedabad|अहमदाबाद": "Gujarat", "chennai|चेन्नई": "Tamil Nadu", "hyderabad|हैदराबाद": "Telangana",
  "bengaluru|bangalore|बेंगलुरु": "Karnataka", "kolkata|कोलकाता": "West Bengal",
};

const YES = word("yes|haan?|haanji|ji|हाँ|हां|जी|hai|है|yeah|yep");
const NO = word("no|nahi|nahin|nai|नहीं|नही|ना|not|don't|do not");
const PRONOUN = /^\s*(?:she|he|her|his|un(?:ki|ka|ke)|us(?:ki|ka|ke)|woh?|vah|उनकी|उनका|उनके|उसकी|उसका|उसके|वह|वो|वे)(?![\p{L}\p{M}])/iu;
const SPEAKER = word("i|i'm|my|main|mai|mera|meri|mere|मैं|मेरा|मेरी|मेरे");
const PREGNANT = word("pregnant|garbhvati|garbhwati|pet se|गर्भवती|breastfeeding|lactating");
const WIDOWED = word("widow|widowed|widower|vidhwa|vidhva|विधवा|विधुर|(?:husband|pati|wife|patni) (?:nahi|nahin) rahe?|पति नहीं रहे");
const COLLEGE = word("college|graduation|b\\.?a|b\\.?sc|b\\.?com|b\\.?tech|कॉलेज|कालेज|ग्रेजुएशन");
const AGE_WORD = "umar|umr|umra|age|aged|उम्र|उमर|आयु";
const YEAR_WORD = "saal|sal|years?(?: old)?|yrs?|baras|साल|वर्ष|बरस";

function findState(original: string): StateName | null {
  for (const state of STATES) {
    if (word(state.toLowerCase()).test(original) || word(STATE_LABELS_HI[state]).test(original)) return state;
    for (const alias of STATE_ALIASES[state] ?? []) {
      // "up" is also an English word: accept it only in capitals or in a phrase about a place.
      const safe = /^[a-z]{2}$/.test(alias)
        ? new RegExp(`\\b${alias.toUpperCase()}\\b|\\b(?:from|in) ${alias}\\b|\\b${alias} (?:ka|ke|ki|se|me|mein)\\b`, "").test(original)
        : word(alias.replace(/\./g, "\\.")).test(original);
      if (safe) return state;
    }
  }
  return null;
}

function findAge(clause: string): number | null {
  const patterns = [
    new RegExp(`(?:${AGE_WORD})[^\\d]{0,12}${NUMBER}`, "iu"),
    new RegExp(`${NUMBER}\\s*(?:${YEAR_WORD})`, "iu"),
    /\b(?:am|is|i'm)\s+(\d{1,3})\b(?!\s*(?:acre|percent|%))/i,
  ];
  for (const p of patterns) {
    const n = Number(p.exec(clause)?.[1]);
    if (Number.isInteger(n) && n >= 0 && n <= 120) return n;
  }
  return null;
}

function findIncome(clause: string): { amount: number; period: IncomePeriod } | null {
  const cue = word(
    "income|kama(?:i|ata|ati|te|ta|ti)|kamai|salary|earn|earns|aay|aamdani|amdani|आय|आमदनी|कमाई|कमाता|कमाती|कमाते|वेतन|rupees?|rs|रुपये|रुपए",
  );
  const monthly = word("mahin[ae]|month|monthly|maheen[ae]|महीना|महीने|माह|मासिक");
  const daily = word("roz|rozana|din|daily|per day|रोज़|रोज|दिन");
  const yearly = word("saalana|salana|yearly|annual|per year|a year|सालाना|वार्षिक|saal|साल");
  if (!cue.test(clause) && !monthly.test(clause) && !word("saalana|salana|annual|सालाना|वार्षिक").test(clause)) return null;
  const amounts = [...clause.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0])).filter((n) => n >= 100);
  const amount = amounts[0];
  if (amount === undefined) return null;
  if (monthly.test(clause)) return { amount, period: "month" };
  if (yearly.test(clause)) return { amount, period: "year" };
  if (daily.test(clause)) return { amount, period: "day" };
  return { amount, period: amount >= 50_000 ? "year" : "month" };
}

function findLand(clause: string): { amount: number; unit: LandUnit } | null {
  for (const [unit, words] of LAND_WORDS) {
    const m = new RegExp(`${NUMBER}\\s*(?:${words})(?![\\p{L}\\p{M}])`, "iu").exec(clause);
    if (m) return { amount: Number(m[1]), unit };
  }
  if (word("zameen|zamin|jameen|jamin|ज़मीन|जमीन|land").test(clause) && NO.test(clause)) return { amount: 0, unit: "acre" };
  return null;
}

function findDisability(clause: string): number | null {
  const about = word("disab(?:ility|led)|divyang|viklang|दिव्यांग|दिव्यांगता|विकलांग|विकलांगता|handicapped").test(clause);
  if (!about) return null;
  const m = /(\d{1,3})\s*(?:%|percent|per cent|pratishat|प्रतिशत|फीसदी)/iu.exec(clause);
  if (m) return Number(m[1]);
  return NO.test(clause) ? 0 : null;
}

const newMember = (relation: Relation, sourceText: string): ExtractedMember => ({
  existingId: null, relation, age: null, gender: RELATION_GENDER[relation] ?? null, maritalStatus: null,
  isStudent: null, occupation: null, educationLevel: null, disabilityPercent: null, isPregnantOrLactating: null,
  confidence: CONFIDENCE, sourceText,
});

export interface AskedQuestion {
  subjectId: string;
  field: AskableField;
}

/** Interprets a bare "yes", "no" or number as the answer to the question just asked. */
function applyShortAnswer(text: string, asked: readonly AskedQuestion[], out: Extraction): void {
  const said = <T>(value: T) => ({ value, confidence: CONFIDENCE, sourceText: text });
  const bare = /^\D{0,12}?(\d+(?:\.\d+)?)\D{0,20}$/u.exec(text);

  for (const { subjectId, field } of asked) {
    if (field === "familyMembers") continue;
    const meta = FIELD_META[field];
    if (subjectId !== "self") {
      if (!isMemberField(field) || out.familyMembers.length > 0) continue;
      const member = { ...newMember("other", text), existingId: subjectId, gender: null };
      // "I am 45" is about the speaker even when the question was about someone else.
      if (bare && !SPEAKER.test(text)) {
        const value = Number(bare[1]);
        if (field === "age") {
          out.age = null;
          out.familyMembers.push({ ...member, age: value });
          return;
        }
        if (field === "disabilityPercent") {
          out.disabilityPercent = null;
          out.familyMembers.push({ ...member, disabilityPercent: value });
          return;
        }
      }
      if (field === "educationLevel" && COLLEGE.test(text)) out.familyMembers.push({ ...member, educationLevel: "undergraduate" });
      continue;
    }
    if (meta.kind === "boolean" && asked.length === 1 && text.length < 40) {
      const answer = NO.test(text) ? false : YES.test(text) ? true : null;
      if (answer === null) continue;
      if (field === "bplCard" || field === "hasBankAccount" || field === "minority" || field === "isPregnantOrLactating") {
        out[field] ??= said(answer);
      }
    } else if (bare) {
      const n = Number(bare[1]);
      if (field === "age") out.age ??= said(n);
      else if (field === "disabilityPercent") out.disabilityPercent ??= said(n);
      else if (field === "annualFamilyIncome") {
        const period = word("mahin[ae]|month|महीना|महीने").test(text) ? "month" : "year";
        out.income ??= { amount: n, period, confidence: IMPLIED, sourceText: text };
      } else if (field === "landHoldingAcres") continue;
      else continue;
      return;
    }
  }
}

export function extractHeuristically(transcript: string, asked: readonly AskedQuestion[] = []): Extraction {
  const out = emptyExtraction();
  const text = normalizeNumbers(transcript);
  const clauses = text
    .split(/[,;।!?\n]+|\.(?!\d)|\s+(?:aur|and|or|और|तथा)\s+/iu)
    .map((c) => c.trim())
    .filter(Boolean);
  const said = <T>(value: T, sourceText: string, confidence = CONFIDENCE) => ({ value, confidence, sourceText });

  const state = findState(text);
  if (state) out.state = said(state, transcript.slice(0, 200));
  else {
    for (const [city, cityState] of Object.entries(CITIES)) {
      if (!word(city).test(text)) continue;
      out.state = said(cityState, city.split("|")[0]!);
      out.ruralUrban = said("urban", city.split("|")[0]!, IMPLIED);
      break;
    }
  }

  let current: ExtractedMember | null = null;
  for (const clause of clauses) {
    const relation = RELATION_WORDS.find(([, pattern]) => pattern.test(clause))?.[0];
    // "my husband is no more" is about the speaker being widowed, not about a relative.
    const ownLoss = /(?:husband|pati|पति|wife|patni|पत्नी)/iu.test(clause) && WIDOWED.test(clause);
    if (ownLoss) {
      out.maritalStatus = said("widowed", clause);
      if (/husband|pati|पति/iu.test(clause)) out.gender = said("female", clause, IMPLIED);
      current = null;
      continue;
    }
    if (relation) {
      current = newMember(relation, clause);
      out.familyMembers.push(current);
      if (relation === "wife" || relation === "husband") {
        out.maritalStatus ??= said("married", clause);
        out.gender ??= said(relation === "wife" ? "male" : "female", clause, IMPLIED);
      }
    } else if (!PRONOUN.test(clause)) {
      current = null;
    }

    const occupation = OCCUPATION_WORDS.find(([, pattern]) => pattern.test(clause))?.[0] ?? null;
    const age = findAge(clause);
    const disability = findDisability(clause);

    if (current) {
      current.age ??= age;
      current.occupation ??= occupation;
      if (occupation === "student") current.isStudent = true;
      if (COLLEGE.test(clause)) {
        current.educationLevel = "undergraduate";
        current.isStudent ??= true;
        current.occupation ??= "student";
      }
      if (WIDOWED.test(clause)) current.maritalStatus = "widowed";
      if (PREGNANT.test(clause)) current.isPregnantOrLactating = !NO.test(clause);
      current.disabilityPercent ??= disability;
    } else {
      const income = findIncome(clause);
      const land = findLand(clause);
      if (income) out.income ??= { ...income, confidence: CONFIDENCE, sourceText: clause };
      if (land) out.land ??= { ...land, confidence: CONFIDENCE, sourceText: clause };
      if (age !== null && !income) out.age ??= said(age, clause);
      if (occupation) out.occupation ??= said(occupation, clause);
      if (disability !== null) out.disabilityPercent ??= said(disability, clause);
      if (WIDOWED.test(clause)) out.maritalStatus ??= said("widowed", clause);
      if (PREGNANT.test(clause)) out.isPregnantOrLactating ??= said(!NO.test(clause), clause);
      if (COLLEGE.test(clause) && occupation === "student") out.educationLevel ??= said("undergraduate", clause);
      if (word("woman|female|mahila|aurat|महिला|औरत").test(clause)) out.gender ??= said("female", clause);
      else if (word("man|male|purush|aadmi|पुरुष|आदमी").test(clause)) out.gender ??= said("male", clause);
    }

    // Household facts count whoever the clause is about.
    if (word("bpl|b\\.p\\.l|बीपीएल|बी पी एल|garibi rekha|गरीबी रेखा").test(clause)) out.bplCard ??= said(!NO.test(clause), clause);
    if (word("bank (?:account|khata)|बैंक (?:खाता|अकाउंट)|bank mein khata").test(clause)) {
      out.hasBankAccount ??= said(!NO.test(clause), clause);
    }
    if (word("antyodaya|antyoday|अंत्योदय").test(clause)) out.rationCardType ??= said("AAY", clause);
    if (word("gaon|gaanv|gav|गाँव|गांव|village|dehat|देहात").test(clause)) out.ruralUrban ??= said("rural", clause);
    if (word("shahar|sheher|शहर|city|town").test(clause)) out.ruralUrban ??= said("urban", clause);
    if (word("kach?cha (?:ghar|makan)|कच्चा (?:घर|मकान)|kutcha|mud house").test(clause)) out.housingStatus ??= said("kutcha", clause);
    else if (word("pakka (?:ghar|makan)|पक्का (?:घर|मकान)|pucca").test(clause)) out.housingStatus ??= said("pucca-owned", clause);
    else if (word("kiraye|kiraya|किराए|किराये|rented").test(clause)) out.housingStatus ??= said("rented", clause);

    const caste: [("SC" | "ST" | "OBC" | "EWS" | "GEN"), RegExp][] = [
      ["OBC", word("obc|o\\.b\\.c|ओबीसी|pichh?da varg|पिछड़ा वर्ग")],
      ["EWS", word("ews|ईडब्ल्यूएस")],
      ["SC", word("sc|एससी|scheduled caste|anusuchit jati|अनुसूचित जाति")],
      ["ST", word("st|एसटी|scheduled tribe|adivasi|आदिवासी|अनुसूचित जनजाति")],
      ["GEN", word("general (?:category|caste)|सामान्य वर्ग")],
    ];
    const found = caste.find(([, pattern]) => pattern.test(clause));
    if (found) out.casteCategory ??= said(found[0], clause);
  }

  applyShortAnswer(text, asked, out);
  return out;
}
