"use client";

import { useDictionary } from "@/components/use-dictionary";
import { submitText } from "@/lib/conversation";
import { getDictionary } from "@/lib/i18n/dictionary";
import { useApp } from "@/lib/store";

const ENGLISH = getDictionary("en").hero.examples;

/** Three things to say, each in the chosen language (Hindi when that is English) and in English. Clicking one sends it. */
export function ExamplePrompts() {
  const { dict, language } = useDictionary();
  const local = language === "en" ? "hi" : language;
  const examples = getDictionary(local).hero.examples;
  const busy = useApp((s) => s.activity !== "idle");
  return (
    <ul aria-label={dict.hero.exampleLabel} className="flex flex-col gap-3">
      {examples.map((example, i) => (
        <li key={example} className="divide-y overflow-hidden rounded-xl border bg-card">
          {([[local, example], ["en", ENGLISH[i]!]] as const).map(([lang, text]) => (
            <button
              key={lang}
              type="button"
              lang={lang}
              disabled={busy}
              onClick={() => submitText(text)}
              className="block w-full px-4 py-3 text-left -outline-offset-3 hover:bg-accent disabled:opacity-60"
            >
              “{text}”
            </button>
          ))}
        </li>
      ))}
    </ul>
  );
}
