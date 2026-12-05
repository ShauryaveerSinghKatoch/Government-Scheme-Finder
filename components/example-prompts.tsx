"use client";

import { useDictionary } from "@/components/use-dictionary";
import { submitText } from "@/lib/conversation";
import { getDictionary } from "@/lib/i18n/dictionary";
import { useApp } from "@/lib/store";

const HINDI = getDictionary("hi").hero.examples;
const ENGLISH = getDictionary("en").hero.examples;

/** Three things to say, each in Hindi and English. Clicking one sends it. */
export function ExamplePrompts() {
  const { dict } = useDictionary();
  const busy = useApp((s) => s.activity !== "idle");
  return (
    <ul aria-label={dict.hero.exampleLabel} className="flex flex-col gap-3">
      {HINDI.map((hindi, i) => (
        <li key={hindi} className="divide-y overflow-hidden rounded-xl border bg-card">
          {([["hi", hindi], ["en", ENGLISH[i]!]] as const).map(([lang, text]) => (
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
