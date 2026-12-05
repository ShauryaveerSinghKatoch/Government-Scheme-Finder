"use client";

import {
  Accessibility, BriefcaseBusiness, CircleCheck, CircleHelp, CircleX, GraduationCap, Hammer, HandCoins, HeartPulse, House,
  Landmark, Shield, Sprout, Venus, type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useDictionary } from "@/components/use-dictionary";
import { localize, optionLabel, personLabel } from "@/lib/i18n/describe";
import { fmt, type Dictionary } from "@/lib/i18n/dictionary";
import type { Language } from "@/lib/i18n/languages";
import type { MatchStatus, SchemeMatch } from "@/lib/matcher/types";
import type { SchemeCategory } from "@/lib/schemas/scheme";

export const CATEGORY_ICONS: Record<SchemeCategory, LucideIcon> = {
  agriculture: Sprout, education: GraduationCap, health: HeartPulse, housing: House, pension: HandCoins, women: Venus,
  employment: Hammer, business: BriefcaseBusiness, insurance: Shield, disability: Accessibility, finance: Landmark,
};

const STATUS_STYLE: Record<MatchStatus, { variant: "strong" | "possible" | "info" | "muted"; Icon: LucideIcon }> = {
  eligible: { variant: "strong", Icon: CircleCheck },
  likely_eligible: { variant: "possible", Icon: CircleCheck },
  need_more_info: { variant: "info", Icon: CircleHelp },
  not_eligible: { variant: "muted", Icon: CircleX },
};

function StatusBadge({ status }: { status: MatchStatus }) {
  const { dict } = useDictionary();
  const { variant, Icon } = STATUS_STYLE[status];
  return <Badge variant={variant}><Icon aria-hidden />{dict.status[status]}</Badge>;
}

/** Icon, colour and words together. A possible match that is still waiting for a detail says so too. */
export function StatusBadges({ match }: { match: SchemeMatch }) {
  const waiting = match.status === "likely_eligible" && match.subjects[0]!.unknown.length > 0;
  return (
    <>
      <StatusBadge status={match.status} />
      {waiting && <StatusBadge status="need_more_info" />}
    </>
  );
}

/** What the card, the table and the drawer say about a match. */
export function describeMatch(match: SchemeMatch, dict: Dictionary, language: Language) {
  const { scheme, status, subjects } = match;
  const people = [...new Set(subjects.map((s) => personLabel(dict, s.relation, scheme.beneficiary)))];
  const unknown = status === "not_eligible" ? [] : [...new Set(subjects[0]!.unknown.map((c) => dict.fields[c.field]))];

  let forWhom: string | null = null;
  if (status !== "not_eligible") {
    const onlySelf = people.length === 1 && people[0] === dict.results.forSelf;
    forWhom = onlySelf ? dict.results.matchedForSelf : fmt(dict.results.matchedFor, { person: people.join(", ") });
  }
  return {
    name: localize(scheme.name, language),
    where: scheme.applicableStates.map((s) => optionLabel(dict, "state", s)).join(", ") || dict.results.central,
    forWhom,
    dependsOn: unknown.length > 0 ? fmt(dict.results.dependsOn, { fields: unknown.join(", ") }) : null,
  };
}
