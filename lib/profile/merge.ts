import { PROFILE_FIELDS, type AskableField, type ProfileFieldName } from "@/lib/domain/fields";
import { RELATION_GENDER } from "@/lib/domain/options";
import type { Extraction, ExtractedMember } from "@/lib/schemas/extraction";
import { profileSchema, type Contradiction, type FamilyMember, type Profile } from "@/lib/schemas/profile";
import { toAcres, toAnnualIncome } from "./normalize";

/** Confidence given to a value that conflicts with something said earlier. */
export const CONFLICT_CONFIDENCE = 0.4;
/** Ceiling for land converted through a unit whose size varies locally. */
const APPROXIMATE_LAND_CONFIDENCE = 0.6;
const MAX_MEMBERS = 20;

type AnyField = { value: unknown; confidence: number; sourceText: string | null } | null;

const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.5);

/** Validates one field against the profile schema; out-of-range values are dropped, never coerced. */
function validField(name: ProfileFieldName, value: unknown): AnyField {
  const parsed = profileSchema.shape[name].safeParse(value);
  return parsed.success ? (parsed.data as AnyField) : null;
}

/** Turns the extraction into profile-shaped fields, doing unit conversion in code. */
function toProfileFields(extraction: Extraction): Partial<Record<ProfileFieldName, AnyField>> {
  const fields: Partial<Record<ProfileFieldName, AnyField>> = {};
  for (const name of PROFILE_FIELDS) {
    if (name === "annualFamilyIncome" || name === "landHoldingAcres") continue;
    const said = extraction[name];
    if (!said) continue;
    const value = typeof said.value === "string" ? said.value.trim() : said.value;
    fields[name] = validField(name, {
      value: name === "age" && typeof value === "number" ? Math.floor(value) : value,
      confidence: clamp01(said.confidence),
      sourceText: said.sourceText.slice(0, 500),
    });
  }

  const { income, land } = extraction;
  if (income) {
    const annual = toAnnualIncome(income.amount, income.period);
    if (annual !== null) {
      fields.annualFamilyIncome = validField("annualFamilyIncome", {
        value: annual,
        confidence: clamp01(income.confidence),
        sourceText: income.sourceText.slice(0, 500),
      });
    }
  }
  if (land) {
    fields.landHoldingAcres = validField("landHoldingAcres", {
      value: null,
      confidence: clamp01(land.confidence),
      sourceText: land.sourceText.slice(0, 500),
      raw: { amount: land.amount, unit: land.unit },
      note: null,
    });
  }
  return fields;
}

/** (Re)computes acres from the spoken amount, e.g. once the state that defines a bigha is known. */
export function recomputeLand(profile: Profile): Profile {
  const land = profile.landHoldingAcres;
  if (!land?.raw) return profile;
  const { acres, approximate, note } = toAcres(land.raw.amount, land.raw.unit, profile.state?.value ?? null);
  return {
    ...profile,
    landHoldingAcres: {
      ...land,
      value: acres,
      note,
      confidence: approximate ? Math.min(land.confidence, APPROXIMATE_LAND_CONFIDENCE) : land.confidence,
    },
  };
}

function comparable(name: ProfileFieldName, field: AnyField): string {
  if (!field) return "";
  if (name === "landHoldingAcres") {
    const land = field as NonNullable<Profile["landHoldingAcres"]>;
    return land.raw ? `${land.raw.amount} ${land.raw.unit}` : `${land.value} acre`;
  }
  return String(field.value).toLowerCase();
}

const MEMBER_KEYS = [
  "age", "gender", "maritalStatus", "isStudent", "occupation", "educationLevel", "disabilityPercent",
  "isPregnantOrLactating",
] as const;

function cleanMember(m: ExtractedMember): Omit<FamilyMember, "id"> {
  const disability = m.disabilityPercent;
  return {
    relation: m.relation,
    age: m.age !== null && m.age >= 0 && m.age <= 120 ? Math.floor(m.age) : null,
    gender: m.gender ?? RELATION_GENDER[m.relation] ?? null,
    maritalStatus: m.maritalStatus,
    isStudent: m.isStudent ?? (m.occupation === "student" ? true : null),
    occupation: m.occupation ?? (m.isStudent ? "student" : null),
    educationLevel: m.educationLevel,
    disabilityPercent: disability !== null && disability >= 0 && disability <= 100 ? disability : null,
    isPregnantOrLactating: m.isPregnantOrLactating,
    confidence: clamp01(m.confidence),
    sourceText: m.sourceText.slice(0, 500),
  };
}

function nextMemberId(members: FamilyMember[]): string {
  const used = members.map((m) => Number(/^m(\d+)$/.exec(m.id)?.[1] ?? 0));
  return `m${Math.max(0, ...used) + 1}`;
}

function mergeMembers(existing: FamilyMember[], extracted: ExtractedMember[]): FamilyMember[] {
  const members = existing.map((m) => ({ ...m }));
  const alreadyUpdated = new Set<string>();

  for (const raw of extracted) {
    const incoming = cleanMember(raw);
    // Without an id, reuse a relative only when nothing says they are a different person:
    // "my daughter is 20" followed by "my daughter is 8" describes two daughters.
    const target =
      (raw.existingId ? members.find((m) => m.id === raw.existingId) : undefined) ??
      members.find(
        (m) =>
          m.relation === incoming.relation &&
          !alreadyUpdated.has(m.id) &&
          (m.age === null || incoming.age === null || m.age === incoming.age),
      );

    if (!target) {
      if (members.length >= MAX_MEMBERS) continue;
      const added = { id: nextMemberId(members), ...incoming };
      members.push(added);
      alreadyUpdated.add(added.id);
      continue;
    }
    const known = Object.fromEntries(MEMBER_KEYS.filter((k) => incoming[k] !== null).map((k) => [k, incoming[k]]));
    Object.assign(target, known, {
      confidence: Math.max(target.confidence, incoming.confidence),
      sourceText: incoming.sourceText || target.sourceText,
    });
    alreadyUpdated.add(target.id);
  }
  return members;
}

/** Conflicts that follow from the values themselves rather than from two statements. */
function logicalContradictions(profile: Profile): Contradiction[] {
  const found: Contradiction[] = [];
  if (profile.gender?.value === "male" && profile.isPregnantOrLactating?.value === true) {
    found.push({ subjectId: "self", field: "gender", statements: ["male", "pregnant or lactating"] });
  }
  const income = profile.annualFamilyIncome?.value ?? 0;
  if (profile.bplCard?.value === true && income >= 1_000_000) {
    found.push({ subjectId: "self", field: "annualFamilyIncome", statements: ["BPL card", `₹${income} per year`] });
  }
  return found;
}

export interface MergeOptions {
  /** Fields the app has just asked about: an answer replaces the old value without a conflict. */
  answeredFields?: readonly AskableField[];
}

/**
 * Merges one utterance into the profile.
 * - unknown (null) never overwrites a known value
 * - explicit corrections and direct answers replace the old value
 * - any other disagreement is flagged, and the surviving value gets low confidence
 */
export function mergeProfile(existing: Profile, extraction: Extraction, options: MergeOptions = {}): Profile {
  const replaceable = new Set<AskableField>([...extraction.corrections, ...(options.answeredFields ?? [])]);
  const incoming = toProfileFields(extraction);
  const merged: Partial<Record<ProfileFieldName, AnyField>> = {};
  const settled = new Set<AskableField>();
  const conflicts: Contradiction[] = [];

  for (const name of PROFILE_FIELDS) {
    const previous = existing[name] as AnyField;
    const next = incoming[name] ?? null;
    merged[name] = previous;
    if (!next) continue;

    if (!previous || replaceable.has(name)) {
      merged[name] = next;
      settled.add(name);
    } else if (comparable(name, previous) === comparable(name, next)) {
      merged[name] = { ...previous, confidence: Math.max(previous.confidence, next.confidence) };
    } else {
      const winner = next.confidence >= previous.confidence ? next : previous;
      merged[name] = { ...winner, confidence: Math.min(winner.confidence, CONFLICT_CONFIDENCE) };
      conflicts.push({
        subjectId: "self",
        field: name,
        statements: [comparable(name, previous), comparable(name, next)],
      });
    }
  }

  const familyMembers = mergeMembers(existing.familyMembers, extraction.familyMembers);
  const subjectIds = new Set(["self", ...familyMembers.map((m) => m.id)]);
  const stated = extraction.contradictions
    .filter((c) => subjectIds.has(c.subjectId))
    .map((c) => ({ ...c, statements: c.statements.slice(0, 4).map((s) => s.slice(0, 300)) }));
  const stillOpen = existing.contradictions.filter((c) => !(c.subjectId === "self" && settled.has(c.field)));

  const profile = recomputeLand({ ...existing, ...(merged as Partial<Profile>), familyMembers, contradictions: [] });

  const unique = new Map<string, Contradiction>();
  for (const c of [...stillOpen, ...stated, ...conflicts, ...logicalContradictions(profile)]) {
    unique.set(`${c.subjectId}:${c.field}`, c);
  }
  return { ...profile, contradictions: [...unique.values()].slice(0, 20) };
}

/** Applies a value the user picked or typed in the UI. `null` clears the field. */
export function setProfileField(
  profile: Profile,
  name: ProfileFieldName,
  value: string | number | boolean | null,
): Profile {
  const next =
    value === null
      ? null
      : {
          value,
          confidence: 1,
          sourceText: null,
          ...(name === "landHoldingAcres" ? { raw: null, note: null } : {}),
        };
  const validated = validField(name, next);
  // An invalid edit must not wipe what was there.
  if (next !== null && validated === null) return profile;
  return recomputeLand({
    ...profile,
    [name]: validated,
    contradictions: profile.contradictions.filter((c) => !(c.subjectId === "self" && c.field === name)),
  });
}

/** Applies a UI edit to a relative. */
export function setMemberField(
  profile: Profile,
  memberId: string,
  patch: Partial<Omit<FamilyMember, "id">>,
): Profile {
  return {
    ...profile,
    familyMembers: profile.familyMembers.map((m) => {
      if (m.id !== memberId) return m;
      const next = { ...m, ...patch, confidence: 1 };
      if (patch.occupation !== undefined) {
        next.isStudent = patch.occupation === null ? null : patch.occupation === "student";
      }
      if (patch.relation !== undefined) next.gender = RELATION_GENDER[patch.relation] ?? next.gender;
      return next;
    }),
    contradictions: profile.contradictions.filter((c) => !(c.subjectId === memberId && c.field in patch)),
  };
}
