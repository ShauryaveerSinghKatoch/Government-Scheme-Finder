"use client";

import { CircleCheck, CircleHelp, CircleX, ExternalLink, MessageCircleQuestion } from "lucide-react";
import { ListenButton } from "@/components/listen-button";
import { describeMatch, StatusBadges } from "@/components/scheme-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useDictionary } from "@/components/use-dictionary";
import { explainScheme, toggleDocument } from "@/lib/conversation";
import { describeCondition, localize } from "@/lib/i18n/describe";
import { fmt } from "@/lib/i18n/dictionary";
import type { SchemeMatch } from "@/lib/matcher/types";
import type { Condition } from "@/lib/schemas/scheme";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";

const TONES = {
  pass: { Icon: CircleCheck, color: "text-strong-foreground" },
  open: { Icon: CircleHelp, color: "text-primary" },
  fail: { Icon: CircleX, color: "text-destructive" },
};

function Conditions({ title, items, tone }: { title: string; items: string[]; tone: keyof typeof TONES }) {
  if (items.length === 0) return null;
  const { Icon, color } = TONES[tone];
  return (
    <section>
      <h3>{title}</h3>
      <ul className="mt-1.5 flex flex-col gap-1.5">
        {items.map((item) => (
          <li key={item} className="flex gap-2">
            <Icon aria-hidden className={cn("mt-0.5 size-5 shrink-0", color)} />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Details({ match }: { match: SchemeMatch }) {
  const { dict, language } = useDictionary();
  const { scheme, status } = match;
  const explanation = useApp((s) => s.explanations[scheme.id]);
  const explaining = useApp((s) => s.explaining.includes(scheme.id));
  const ready = useApp((s) => s.readyDocuments);

  const { name, where, forWhom } = describeMatch(match, dict, language);
  const matched = status !== "not_eligible";
  const best = match.subjects[0]!;
  const describe = (conditions: Condition[]) => [...new Set(conditions.map((c) => describeCondition(dict, c)))];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <StatusBadges match={match} />
          {forWhom && <Badge>{forWhom}</Badge>}
        </div>
        <p className="text-sm text-muted-foreground">{where} · {dict.category[scheme.category]} · {scheme.ministry}</p>
        <p>{localize(scheme.description, language)}</p>
        {explanation && (
          <p lang={explanation.language} className="rounded-lg bg-secondary px-4 py-3 text-secondary-foreground">
            {explanation.text}
          </p>
        )}
        {matched && (
          <div className="flex flex-wrap gap-2">
            <ListenButton
              id={`scheme-${scheme.id}`}
              about={name}
              disabled={explaining}
              getSegments={async () => {
                const segment = await explainScheme(scheme.id);
                return segment ? [segment] : [];
              }}
            />
            {!explanation && (
              <Button variant="ghost" size="sm" disabled={explaining} onClick={() => void explainScheme(scheme.id)}>
                <MessageCircleQuestion aria-hidden />
                {explaining ? dict.results.explaining : dict.results.explain}
              </Button>
            )}
          </div>
        )}
      </div>

      <section>
        <h3>{dict.results.benefits}</h3>
        <ul className="mt-1.5 list-disc pl-5">
          {scheme.benefits.map((b) => <li key={b.en}>{localize(b, language)}</li>)}
        </ul>
      </section>

      <Conditions title={dict.results.whyNot} items={describe(best.failed)} tone="fail" />
      <Conditions title={dict.results.why} items={describe(best.passed)} tone="pass" />
      <Conditions title={dict.results.stillNeeded} items={describe(best.unknown)} tone="open" />
      {matched && (
        <Conditions title={dict.results.checkYourself} items={scheme.manualChecks.map((c) => localize(c, language))} tone="open" />
      )}

      <section>
        <h3>{dict.results.documents}</h3>
        {scheme.documents.length === 0 && <p>{dict.results.documentsUnknown}</p>}
        <ul className="mt-1">
          {scheme.documents.map((document, i) => {
            const key = `${scheme.id}:${i}`;
            return (
              <li key={key}>
                <label className="flex min-h-11 items-center gap-3 xl:min-h-9">
                  <input
                    type="checkbox"
                    checked={ready.includes(key)}
                    onChange={() => toggleDocument(key)}
                    className="size-5 shrink-0 accent-primary"
                  />
                  {localize(document, language)}
                </label>
              </li>
            );
          })}
        </ul>
      </section>

      {scheme.applicationUrl ? (
        <Button asChild>
          <a href={scheme.applicationUrl} target="_blank" rel="noopener noreferrer">
            <ExternalLink aria-hidden />
            {dict.results.apply}
            <span className="sr-only">: {name} ({dict.results.opensNewTab})</span>
          </a>
        </Button>
      ) : (
        <p className="font-semibold">{dict.results.applyUnknown}</p>
      )}

      <div className="border-t pt-4 text-sm text-muted-foreground">
        <p>{dict.disclaimer}</p>
        <p className="mt-2">
          {scheme.lastVerified
            ? fmt(dict.results.lastVerified, {
                date: new Date(scheme.lastVerified).toLocaleDateString(`${language}-IN`, {
                  day: "numeric", month: "long", year: "numeric", timeZone: "UTC", numberingSystem: "latn",
                }),
              })
            : dict.results.neverVerified}
        </p>
      </div>
    </div>
  );
}

/** Full details of one scheme, over the right side of the screen. */
export function SchemeDrawer() {
  const { dict, language } = useDictionary();
  const match = useApp((s) => s.matches.find((m) => m.scheme.id === s.openSchemeId));

  return (
    <Sheet open={match !== undefined} onOpenChange={(open) => !open && useApp.setState({ openSchemeId: null })}>
      {match && (
        <SheetContent
          side="right"
          title={localize(match.scheme.name, language)}
          closeLabel={dict.top.close}
          className="md:w-[34rem]"
          onEscapeKeyDown={(event) => {
            // The first Esc only stops the voice (see useShortcuts); the next one closes the drawer.
            if (useApp.getState().speakingId !== null) event.preventDefault();
          }}
        >
          <Details key={match.scheme.id} match={match} />
        </SheetContent>
      )}
    </Sheet>
  );
}
