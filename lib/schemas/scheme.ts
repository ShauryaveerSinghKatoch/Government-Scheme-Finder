import { z } from "zod";
import { PROFILE_FIELDS } from "@/lib/domain/fields";
import { RELATIONS } from "@/lib/domain/options";
import { STATES } from "@/lib/domain/states";

export const SCHEME_CATEGORIES = [
  "agriculture", "education", "health", "housing", "pension", "women", "employment", "business",
  "insurance", "disability", "finance",
] as const;
export type SchemeCategory = (typeof SCHEME_CATEGORIES)[number];

const scalar = z.union([z.string(), z.number(), z.boolean()]);
const ruleField = z.enum([...PROFILE_FIELDS, "relation"]);

const leaf = <Op extends string, V extends z.ZodType>(op: Op, value: V) =>
  z.object({ field: ruleField, op: z.literal(op), value });

/** e.g. { field: "age", op: "between", value: [18, 40] } (bounds inclusive) */
export const conditionSchema = z.discriminatedUnion("op", [
  leaf("eq", scalar),
  leaf("neq", scalar),
  leaf("in", z.array(scalar).min(1)),
  leaf("notIn", z.array(scalar).min(1)),
  leaf("gt", z.number()),
  leaf("gte", z.number()),
  leaf("lt", z.number()),
  leaf("lte", z.number()),
  leaf("between", z.tuple([z.number(), z.number()])),
]);
export type Condition = z.infer<typeof conditionSchema>;

export type RuleNode = Condition | { any: RuleNode[] } | { all: RuleNode[] };
export const ruleNodeSchema: z.ZodType<RuleNode> = z.lazy(() =>
  z.union([
    conditionSchema,
    z.object({ any: z.array(ruleNodeSchema).min(1) }),
    z.object({ all: z.array(ruleNodeSchema).min(1) }),
  ]),
);

export const eligibilityRuleSchema = z.object({
  rule: ruleNodeSchema,
  /** 3 = the defining trait of the scheme's audience; 1 = an ordinary condition. */
  weight: z.number().int().min(1).max(3),
  /** Always true in seed data: criteria change and must be re-checked by a person. */
  needsVerification: z.boolean(),
  comment: z.string().min(1),
});
export type EligibilityRule = z.infer<typeof eligibilityRuleSchema>;

const text = z.string().min(1);
/** English and Hindi are stored in the record; other languages are added from `data/translations/` on load. */
const localized = z.object({
  en: text, hi: text,
  bn: text.optional(), mr: text.optional(), ta: text.optional(), te: text.optional(),
  gu: text.optional(), kn: text.optional(), ml: text.optional(), pa: text.optional(),
});
export type Localized = z.infer<typeof localized>;

export const schemeSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    name: localized,
    ministry: z.string().min(1),
    level: z.enum(["central", "state"]),
    /** Empty = all India. */
    applicableStates: z.array(z.enum(STATES)),
    category: z.enum(SCHEME_CATEGORIES),
    description: localized,
    benefits: z.array(localized).min(1),
    /** Who the rules describe: the speaker, a relative, either, or the household as a unit. */
    beneficiary: z.enum(["self", "family", "any", "household"]),
    /** For `beneficiary: "family"`: the relations that can qualify. */
    relations: z.array(z.enum(RELATIONS)).optional(),
    eligibility: z.array(eligibilityRuleSchema).min(1),
    /** Conditions the profile cannot answer. `capsStatus` stops the scheme from ever being a "strong" match. */
    manualChecks: z.array(localized.extend({ capsStatus: z.boolean() })),
    documents: z.array(localized),
    /** `null` with a `todo` when no official URL could be confirmed. */
    applicationUrl: z.url({ protocol: /^https$/ }).nullable(),
    sources: z.array(z.url()),
    /** Date the benefits and rules were last compared with a source in `sources`; `null` = never. */
    lastVerified: z.iso.date().nullable(),
    todo: z.string().nullable(),
  })
  .refine((s) => (s.level === "state") === (s.applicableStates.length > 0), {
    message: "State schemes need applicableStates; central schemes must leave it empty",
  });
export type Scheme = z.infer<typeof schemeSchema>;

export const schemeListSchema = z.array(schemeSchema).refine(
  (list) => new Set(list.map((s) => s.id)).size === list.length,
  { message: "Scheme ids must be unique" },
);
