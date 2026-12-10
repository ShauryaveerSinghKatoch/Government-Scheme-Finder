"use client";

import { Info, LayoutGrid, Plus, Search, Share2, Table2 } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { ExamplePrompts } from "@/components/example-prompts";
import { QuestionCard } from "@/components/question-card";
import { QuestionProgress } from "@/components/question-progress";
import { SchemeCard } from "@/components/scheme-card";
import { CATEGORY_ICONS } from "@/components/scheme-parts";
import { SchemeTable } from "@/components/scheme-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useDictionary } from "@/components/use-dictionary";
import { toggleRefineQuestion } from "@/lib/conversation";
import { fallbackQuestion, localize } from "@/lib/i18n/describe";
import { fmt, type Dictionary } from "@/lib/i18n/dictionary";
import type { Language } from "@/lib/i18n/languages";
import { isPromising, STATUS_ORDER } from "@/lib/matcher/match";
import { missingKey } from "@/lib/matcher/missing";
import type { SchemeMatch } from "@/lib/matcher/types";
import { SCHEME_CATEGORIES, type SchemeCategory } from "@/lib/schemas/scheme";
import { whatsAppUrl } from "@/lib/share";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";

type Sort = "best" | "category" | "status";
type Layout = "grid" | "table";

/** `matches` arrive best first, and sorting is stable, so that order remains within each group. */
function sortMatches(matches: SchemeMatch[], sort: Sort, dict: Dictionary, language: Language): SchemeMatch[] {
  const byText = (a: string, b: string) => a.localeCompare(b, language);
  if (sort === "category") {
    return [...matches].sort((a, b) => byText(dict.category[a.scheme.category], dict.category[b.scheme.category]));
  }
  if (sort === "status") {
    return [...matches].sort(
      (a, b) =>
        STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
        byText(localize(a.scheme.name, language), localize(b.scheme.name, language)),
    );
  }
  return matches;
}

function matchesSearch({ scheme }: SchemeMatch, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  // Every language, so "pension" also finds a scheme shown in Tamil.
  const text = [scheme.name, scheme.description, ...scheme.benefits].flatMap((t) => Object.values(t)).join(" ").toLowerCase();
  return words.every((word) => text.includes(word));
}

/** Optional questions. Nothing is asked until a chip is tapped, and then only that one. */
function Refine() {
  const { dict } = useDictionary();
  const refine = useApp((s) => s.refine);
  const question = useApp((s) => s.questions[0]);
  const busy = useApp((s) => s.activity === "processing");
  if (refine.length === 0 && !question) return null;
  return (
    <section aria-labelledby="refine-title" className="flex flex-col gap-3 rounded-xl bg-secondary p-4">
      <div>
        <h3 id="refine-title">{dict.results.refineTitle}</h3>
        <p className="text-sm">{dict.results.refineBody}</p>
      </div>
      {/* One sideways row on phones, so the schemes stay near the top. */}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0 md:pb-0">
        {refine.map((item) => {
          const open = question !== undefined && missingKey(question) === missingKey(item);
          return (
            <Button
              key={missingKey(item)}
              size="sm"
              variant={open ? "default" : "outline"}
              aria-expanded={open}
              disabled={busy}
              className="border text-left text-sm font-medium max-md:shrink-0"
              onClick={() => toggleRefineQuestion(item)}
            >
              <Plus aria-hidden className={cn("transition-transform", open && "rotate-45")} />
              {fallbackQuestion(dict, item)}
            </Button>
          );
        })}
      </div>
      {question && <QuestionCard key={missingKey(question)} question={question} autoFocus />}
    </section>
  );
}

function EmptyState() {
  const { dict } = useDictionary();
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 py-4 xl:py-8">
      <div>
        <h2 className="text-2xl">{dict.results.emptyTitle}</h2>
        <p className="mt-1 text-muted-foreground">{dict.results.emptyBody}</p>
      </div>
      <ExamplePrompts />
    </div>
  );
}

function CollectingState() {
  const { dict } = useDictionary();
  const count = useApp((s) => s.matches.filter(isPromising).length);
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 py-4 xl:py-8">
      <div>
        <h2 className="text-2xl">{dict.results.collectingTitle}</h2>
        <p className="mt-1 text-muted-foreground">{dict.results.collectingBody}</p>
      </div>
      <div className="flex flex-col gap-4 rounded-xl border bg-card p-5">
        <p className="text-lg font-semibold">{fmt(dict.results.soFar, { count })}</p>
        <QuestionProgress />
      </div>
    </div>
  );
}

function Results() {
  const { dict, language } = useDictionary();
  const matches = useApp((s) => s.matches);
  const loading = useApp((s) => s.activity === "processing");
  const [category, setCategory] = useState<SchemeCategory | "all">("all");
  const [sort, setSort] = useState<Sort>("best");
  const [layout, setLayout] = useState<Layout>("grid");
  const [search, setSearch] = useState("");
  const [showNotMatched, setShowNotMatched] = useState(false);
  const query = useDeferredValue(search);

  const open = matches.filter((m) => m.status !== "not_eligible");
  const categories = SCHEME_CATEGORIES.filter((c) => open.some((m) => m.scheme.category === c));
  // A filter can disappear after an edit; fall back to showing everything.
  const active = category !== "all" && categories.includes(category) ? category : "all";
  const inView = matches.filter((m) => (active === "all" || m.scheme.category === active) && matchesSearch(m, query));
  const visible = sortMatches(inView.filter((m) => m.status !== "not_eligible"), sort, dict, language);
  const notMatched = sortMatches(inView.filter((m) => m.status === "not_eligible"), sort, dict, language);
  const promising = open.filter(isPromising);

  const list = (items: SchemeMatch[]) => (
    <>
      {layout === "table" && <div className="hidden md:block"><SchemeTable matches={items} /></div>}
      <ul className={cn("grid gap-3 sm:grid-cols-2 lg:max-xl:grid-cols-3", layout === "table" && "md:hidden")}>
        {items.map((m) => <li key={m.scheme.id}><SchemeCard match={m} /></li>)}
      </ul>
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 className="text-2xl">{dict.results.title}</h2>
          <p role="status" className="text-muted-foreground">
            {loading && matches.length === 0 ? dict.mic.processing : fmt(dict.results.count, { count: visible.length })}
          </p>
        </div>
        {promising.length > 0 && (
          <Button asChild size="sm" variant="secondary">
            <a href={whatsAppUrl(promising, language, dict)} target="_blank" rel="noopener noreferrer">
              <Share2 aria-hidden />
              {dict.results.share}
              <span className="sr-only"> ({dict.results.opensNewTab})</span>
            </a>
          </Button>
        )}
      </div>
      <p className="flex gap-2 text-sm text-muted-foreground">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0" />{dict.disclaimer}
      </p>

      <Refine />

      {open.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-52 flex-1">
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={dict.results.search}
                aria-label={dict.results.search}
                className="pl-10 xl:pl-10"
              />
            </div>
            <label className="flex items-center gap-2 text-sm font-semibold">
              <span className="shrink-0">{dict.results.sort}</span>
              <NativeSelect value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
                <option value="best">{dict.results.sortBest}</option>
                <option value="category">{dict.results.sortCategory}</option>
                <option value="status">{dict.results.sortStatus}</option>
              </NativeSelect>
            </label>
            <div role="group" aria-label={dict.results.layout} className="hidden gap-1 md:flex">
              {([["grid", LayoutGrid], ["table", Table2]] as const).map(([value, Icon]) => (
                <Button
                  key={value}
                  size="sm"
                  variant={layout === value ? "default" : "ghost"}
                  aria-pressed={layout === value}
                  onClick={() => setLayout(value)}
                >
                  <Icon aria-hidden />{dict.results[value]}
                </Button>
              ))}
            </div>
          </div>
          <div
            role="group"
            aria-label={dict.results.filterLabel}
            className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0"
          >
            {(["all", ...categories] as const).map((c) => {
              const Icon = c === "all" ? null : CATEGORY_ICONS[c];
              return (
                <Button
                  key={c}
                  size="sm"
                  variant={active === c ? "default" : "outline"}
                  aria-pressed={active === c}
                  className="shrink-0 border"
                  onClick={() => setCategory(c)}
                >
                  {Icon && <Icon aria-hidden />}
                  {c === "all" ? dict.results.all : dict.category[c]}
                </Button>
              );
            })}
          </div>
        </div>
      )}

      {visible.length > 0 && list(visible)}
      {visible.length === 0 && open.length > 0 && (
        <div className="flex flex-col items-start gap-3">
          <p>{dict.results.noneFound}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSearch("");
              setCategory("all");
            }}
          >
            {dict.results.resetFilters}
          </Button>
        </div>
      )}
      {open.length === 0 && !loading && <p>{dict.chat.summaryNone}</p>}

      {notMatched.length > 0 && (
        <div className="flex flex-col gap-3">
          <Button
            variant="ghost"
            size="sm"
            className="self-start"
            aria-expanded={showNotMatched}
            onClick={() => setShowNotMatched(!showNotMatched)}
          >
            {showNotMatched ? dict.results.hideNotMatched : fmt(dict.results.showNotMatched, { count: notMatched.length })}
          </Button>
          {showNotMatched && list(notMatched)}
        </div>
      )}
    </div>
  );
}

export function SchemeResults() {
  const phase = useApp((s) => s.phase);
  const started = useApp((s) => s.messages.length > 0);
  if (phase === "results") return <Results />;
  return started ? <CollectingState /> : <EmptyState />;
}
