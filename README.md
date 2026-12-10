# Yojana Saathi

A voice-first helper that lets people in India find government schemes by speaking. You say who you are in
Hindi, Hinglish, English or another Indian language. The app builds an eligibility profile, asks at most
five short questions, and shows schemes that may suit you or your family, with reasons, documents and the official link.

> Results are indicative. They are not an official eligibility decision. Always confirm on the official portal or
> at the nearest Common Service Centre (CSC). This is not a government website.

## Setup

Needs Node.js 20 or later.

```bash
npm install
cp .env.example .env.local   # add to the file if you already have one
npm run dev                  # http://localhost:3000
```

Voice input needs `localhost` or HTTPS, and works best in Chrome on Android or desktop.

**Without an OpenAI key the app still runs.** A simple rule-based extractor (Hindi, Hinglish, English) replaces the
LLM, questions and explanations come from templates, and the browser handles speech. A banner tells the user.

| Variable | Purpose |
| --- | --- |
| `OPENAI_API_KEY` | Server only. Never sent to the browser. |
| `OPENAI_MODEL` | Chat model that supports Structured Outputs |
| `OPENAI_REASONING_EFFORT` | Optional; leave empty for the model's default |
| `OPENAI_STT_MODEL`, `OPENAI_TTS_MODEL`, `OPENAI_TTS_VOICE` | Speech models; leave empty to switch them off |
| `STT_PROVIDER`, `TTS_PROVIDER` | `browser` (default) or `openai`; the other one is the fallback |
| `TRUSTED_PROXY_HOPS` | Proxies in front of the app, used to find the client address for rate limiting |

| Command | What it does |
| --- | --- |
| `npm run dev` / `npm run build` / `npm start` | Develop, build, serve the build |
| `npm test` | Vitest: question limits, matcher, profile merge, redaction, offline extraction, LLM guard, data, API routes |
| `npm run typecheck` / `npm run lint` | TypeScript (strict) and ESLint |

## Architecture

```mermaid
flowchart TD
  subgraph Browser
    Mic[Mic button] --> STT{{STTProvider}}
    STT -->|Web Speech API| R1[Redact]
    Text[Text box] --> R1
    Store[(Zustand store<br/>memory only)]
    Cards[Details, conversation, schemes]
    TTS{{TTSProvider}} --> Speaker[Speaker]
    Store --> Cards
    Cards --> TTS
  end

  STT -->|recording| A1["/api/stt"]
  A1 -->|redacted text| R1
  R1 --> A2["/api/extract"]
  A2 --> R2[Redact again] --> LLM1[LLM with Structured Outputs]
  LLM1 -.->|no key or failure| Rules[Rule-based extractor]
  LLM1 --> Merge[Normalise and merge<br/>income, land, conflicts]
  Rules --> Merge
  Merge --> Store

  Store --> A3["/api/match"]
  Repo[(SchemeRepository<br/>data/schemes.json)] --> Engine[Rule engine, pure TypeScript]
  A3 --> Engine --> Planner[Question planner<br/>max 5, then results] --> Store

  Store -->|planned questions only| A4["/api/followup"] --> Guard
  Store --> A5["/api/explain"] --> Guard[LLM text checks<br/>no promises, links or new numbers]
  Guard -.->|failed check| Template[Template text]
  Guard --> Store
  Template --> Store
  TTS -->|text| A6["/api/tts"]
```

**The LLM never decides who matches or what is asked.** It turns speech into structured facts, and scheme records into simple
sentences. Matching, income and land arithmetic, and conflict handling are plain code with tests.

| Folder | Contents |
| --- | --- |
| `app/api/` | `extract`, `match`, `followup`, `explain`, `stt`, `tts` |
| `components/` | Screens; `components/ui/` holds the shadcn-style primitives |
| `data/schemes.json` | Scheme records, in English and Hindi |
| `data/translations/` | Scheme text in the other eight languages, keyed by the English text |
| `lib/domain/`, `lib/schemas/` | Fields, options, states; Zod schemas and types |
| `lib/config/questions.ts` | Question tiers, limits and stop phrases |
| `lib/questions/` | Decides the next questions, when to stop, and the refine chips |
| `lib/matcher/` | Rule engine, family matching, missing fields |
| `lib/profile/` | Unit conversion, merging, rule-based extraction |
| `lib/redaction/` | Removes Aadhaar, phone, account, PAN, IFSC, UPI and e-mail |
| `lib/prompts/`, `lib/llm/` | Prompts; OpenAI client, output checks and fallbacks |
| `lib/stt/`, `lib/tts/` | Speech providers |
| `lib/i18n/` | Languages and dictionaries |
| `lib/server/` | Environment, rate limiting, errors, audio checks |

### How matching works

Each rule gives **pass**, **fail** or **unknown**. Something the person has not mentioned is never a failure.

| Status | Shown as | When |
| --- | --- | --- |
| `eligible` | Strong match | Every rule passes on facts we are confident about, and no capping manual check remains |
| `likely_eligible` | Possible match | Nothing fails and most of the weight passes |
| `need_more_info` | Need more info | Nothing fails but too much is unknown; the card says what it depends on |
| `not_eligible` | Does not seem to match | At least one rule fails |

Schemes are checked for the speaker and for each relative mentioned. Relatives share household facts such as state
and income, but never personal ones such as age or occupation.

### How questions stop

```mermaid
stateDiagram-v2
  [*] --> Collecting
  Collecting --> Planning: message, answer, skip or edit
  Planning --> Asking: core field missing, or a secondary<br/>answer would change the results
  Asking --> Planning: answered or "don't know"
  Planning --> Results: nothing useful left, or 5 asked
  Collecting --> Results: "bas", "yojana dikhao",<br/>Show schemes now
  Asking --> Results: "bas", "yojana dikhao",<br/>Show schemes now
  Results --> Results: new message, edit or refine chip<br/>(match again, never ask)
  Results --> [*]: Clear my data
```

| Tier | Fields | Asked |
| --- | --- | --- |
| Core | State, age, gender, occupation, family income | When missing |
| Secondary | Caste category, village or city, land (farmers), family (if mentioned), education (students) | Only if an answer could rule out a listed match, or bring a scheme into the top 10 |
| Niche | Everything else | Never; offered as an optional "Refine your results" chip |

At most 5 questions in a conversation, 2 at a time, and never the same one twice. Change this in
`lib/config/questions.ts`; `tests/questions.test.ts` checks it.

### Layout

| Width | Layout |
| --- | --- |
| 1280px and up | Details, conversation and schemes side by side, up to 1440px wide |
| 768 to 1279px | Tabs for conversation and schemes; details in a drawer |
| Below 768px | Tabs for chat, details and schemes, with the microphone always in reach |

Shortcuts: **Ctrl+M** starts or stops the microphone, **Esc** stops the voice, **/** moves to the text box.

## Add a scheme

1. Add an object to `data/schemes.json`. Copy a similar one; `lib/schemas/scheme.ts` documents every field.

   ```jsonc
   {
     "id": "xx-example",                        // unique, never change it later
     "name": { "en": "…", "hi": "…" },
     "ministry": "…",
     "level": "state",                          // or "central"
     "applicableStates": ["Bihar"],             // [] for central schemes
     "category": "pension",
     "description": { "en": "…", "hi": "…" },
     "benefits": [{ "en": "…", "hi": "…" }],
     "beneficiary": "any",                      // self, family, any or household
     "eligibility": [
       {
         "rule": { "field": "age", "op": "gte", "value": 60 },
         "weight": 3,                           // 3 = the trait that defines the scheme
         "needsVerification": true,
         "comment": "Where this came from and what to check"
       },
       {
         "rule": { "any": [
           { "field": "bplCard", "op": "eq", "value": true },
           { "field": "rationCardType", "op": "in", "value": ["AAY", "BPL"] }
         ] },
         "weight": 2, "needsVerification": true, "comment": "…"
       }
     ],
     "manualChecks": [{ "en": "…", "hi": "…", "capsStatus": true }], // conditions the app cannot check
     "documents": [{ "en": "Aadhaar card", "hi": "आधार कार्ड" }],
     "applicationUrl": null,                    // official https link, or null if unsure
     "sources": [],
     "lastVerified": null,                      // YYYY-MM-DD, only after reading the source
     "todo": "What still has to be checked"
   }
   ```

2. Operators: `eq`, `neq`, `in`, `notIn`, `gt`, `gte`, `lt`, `lte`, `between`. Combine with `any` or `all`.
3. Never guess an amount or link. Leave it out and describe the gap in `todo`.
4. Run `npm test`. Malformed records fail there and at startup.

## Languages

The interface is fully translated into Hindi, English, Bengali, Marathi, Tamil, Telugu, Gujarati, Kannada, Malayalam
and Punjabi (`lib/i18n/locales/`). The eight languages other than Hindi and English were machine-assisted; have a
native speaker review each one before launch.

Scheme names, descriptions, benefits, checks and documents are shown in all ten languages. English and Hindi live in
`data/schemes.json`; the other eight are in `data/translations/<code>.json`, each mapping an English text to its
translation (so "Aadhaar card" is translated once for every scheme). They are added to the records when the data loads
(`lib/data/translations.ts`). The ministry name and the official links stay in English.

When you change or add English text in `data/schemes.json`, add the same text to every translation file.
`tests/data.test.ts` fails if a text has no translation, if a translation is no longer used, or if a translation's
numbers (amounts, ages, percentages) differ from the English.

To add a language, add it to `lib/i18n/languages.ts` with its speech code (for example `or-IN`), copy `en.ts` to a new
locale file typed as `Dictionary`, and register it in `lib/i18n/dictionary.ts`. TypeScript reports missing keys, and
`tests/data.test.ts` checks that every text keeps its `{placeholders}` and is not left in English.

## Privacy and safety

- Conversations, profiles and audio are never stored on the server or written to logs. The profile lives in page memory
  and disappears on reload or with **Clear my data**.
- Private numbers are redacted in the browser and again on the server before any text reaches the LLM. Redaction is
  pattern-based, so it reduces risk but cannot catch everything.
- **Audio itself cannot be redacted.** With OpenAI transcription, the recording goes to OpenAI. With browser speech,
  Chrome sends it to Google. Say so in your privacy notice.
- Text sent to OpenAI uses `store: false`. OpenAI's own data-retention terms still apply.
- LLM text that promises a benefit, contains a link, or mentions a number missing from the scheme record is replaced
  by a template.
- Routes check the origin, validate input, limit size and rate, and return errors in the user's language.

## Known limitations

- **Scheme data is not verified.** All rules are marked `needsVerification`. Only records with a `lastVerified` date
  were compared with a source, some of them only through search results quoting it. Review every record before launch.
- **OpenAI text-to-speech has an end date.** OpenAI has announced that all current `/v1/audio/speech` models shut down
  on 6 January 2027. Browser speech is the default; a new `TTSProvider` is needed for anything better.
- **Eight translations are unreviewed** (bn, mr, ta, te, gu, kn, ml, pa), both the interface and the scheme text. The
  scheme text matters most: check amounts and conditions against the English before launch.
- **Browser speech varies.** Firefox has no recognition, and many devices lack voices for some languages.
- **The offline extractor is basic.** It knows common Hindi, Hinglish and English phrases only.
- **Bigha and katha differ between districts.** Conversions use one typical value per state and are marked for checking.
- **Rate limits are per process.** Use a shared store (implement `RateLimiter`) with more than one instance.
- **Recording length is reported by the client.** The server enforces size, not decoded duration.
- **Not tested with real users, screen readers or low-end phones.**

## Next steps

1. **Official data:** ingest schemes from myScheme through an approved route, with a review queue and change alerts.
2. **Bhashini:** add STT, translation and TTS providers for wider dialect coverage.
3. **Offline / PWA:** cache the app and scheme data. The matcher is pure TypeScript and can run on the device.
4. **IVR and WhatsApp:** reuse the same API for feature phones and chat.
5. **Analytics:** privacy-preserving counts only, such as completion rate and unanswered questions. No transcripts.
6. **OpenAI cost monitoring:** record tokens and audio seconds per route, with budget alerts and a daily cap.
