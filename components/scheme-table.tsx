"use client";

import { SchemeLink } from "@/components/scheme-card";
import { CATEGORY_ICONS, describeMatch, StatusBadges } from "@/components/scheme-parts";
import { useDictionary } from "@/components/use-dictionary";
import { localize } from "@/lib/i18n/describe";
import type { SchemeMatch } from "@/lib/matcher/types";

export function SchemeTable({ matches }: { matches: readonly SchemeMatch[] }) {
  const { dict, language } = useDictionary();
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <table className="w-full min-w-160 text-left text-sm">
        <caption className="sr-only">{dict.results.title}</caption>
        <thead className="border-b bg-muted">
          <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:font-bold">
            <th scope="col">{dict.results.columnScheme}</th>
            <th scope="col">{dict.results.columnCategory}</th>
            <th scope="col">{dict.results.columnStatus}</th>
            <th scope="col">{dict.results.columnFor}</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {matches.map((match) => {
            const { scheme } = match;
            const { name, where, forWhom, dependsOn } = describeMatch(match, dict, language);
            const Icon = CATEGORY_ICONS[scheme.category];
            return (
              <tr key={scheme.id} className="relative hover:bg-accent/50 [&>*]:px-3 [&>*]:py-3 [&>*]:align-top">
                <th scope="row" className="w-2/5 font-normal">
                  <span className="text-base font-bold"><SchemeLink match={match} name={name} /></span>
                  <span className="block text-muted-foreground">{where}</span>
                  <span className="mt-1 block">{localize(scheme.benefits[0]!, language)}</span>
                </th>
                <td>
                  <span className="flex items-center gap-1.5">
                    <Icon aria-hidden className="size-4 shrink-0" />{dict.category[scheme.category]}
                  </span>
                </td>
                <td>
                  <span className="flex flex-col items-start gap-1.5 whitespace-nowrap"><StatusBadges match={match} /></span>
                  {dependsOn && <span className="mt-1.5 block text-muted-foreground">{dependsOn}</span>}
                </td>
                <td>{forWhom}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
