"use client";

import { CATEGORY_ICONS, describeMatch, StatusBadges } from "@/components/scheme-parts";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { useDictionary } from "@/components/use-dictionary";
import { localize } from "@/lib/i18n/describe";
import type { SchemeMatch } from "@/lib/matcher/types";
import { useApp } from "@/lib/store";

/** Opens the drawer. Stretched over its card or table row, so the whole area can be clicked. */
export function SchemeLink({ match, name }: { match: SchemeMatch; name: string }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={() => useApp.setState({ openSchemeId: match.scheme.id })}
      className="text-left after:absolute after:inset-0 after:rounded-xl"
    >
      {name}
    </button>
  );
}

export function SchemeCard({ match }: { match: SchemeMatch }) {
  const { dict, language } = useDictionary();
  const { scheme } = match;
  const { name, where, forWhom, dependsOn } = describeMatch(match, dict, language);
  const CategoryIcon = CATEGORY_ICONS[scheme.category];

  return (
    <Card className="relative flex h-full flex-col gap-3 p-4 transition-colors focus-within:border-primary hover:border-primary hover:bg-accent/40">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
          <CategoryIcon aria-hidden className="size-6" />
          <span className="sr-only">{dict.category[scheme.category]}</span>
        </span>
        <div className="min-w-0">
          <h3><SchemeLink match={match} name={name} /></h3>
          <p className="text-sm text-muted-foreground">{where}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <StatusBadges match={match} />
        {forWhom && <Badge>{forWhom}</Badge>}
      </div>
      <p className="text-sm">{localize(scheme.benefits[0]!, language)}</p>
      {dependsOn && <p className="mt-auto border-t pt-2 text-sm text-muted-foreground">{dependsOn}</p>}
    </Card>
  );
}
