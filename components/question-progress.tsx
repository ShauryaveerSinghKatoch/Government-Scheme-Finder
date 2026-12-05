"use client";

import { ListChecks } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDictionary } from "@/components/use-dictionary";
import { MAX_TOTAL_QUESTIONS } from "@/lib/config/questions";
import { showSchemesNow } from "@/lib/conversation";
import { fmt } from "@/lib/i18n/dictionary";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";

/** "Question 2 of max 5" and the way out. Stays in view until results are shown. */
export function QuestionProgress({ className }: { className?: string }) {
  const { dict } = useDictionary();
  const asked = useApp((s) => s.asked.length);
  const pending = useApp((s) => s.questions.length);
  const busy = useApp((s) => s.activity === "processing");
  const current = pending > 0 ? asked - pending + 1 : asked;

  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-x-4 gap-y-2", className)}>
      <div className="min-w-32 flex-1">
        {current > 0 && (
          <p className="text-sm font-semibold">{fmt(dict.chat.progress, { n: current, max: MAX_TOTAL_QUESTIONS })}</p>
        )}
        <div aria-hidden className="mt-1.5 flex gap-1">
          {Array.from({ length: MAX_TOTAL_QUESTIONS }, (_, i) => (
            <span key={i} className={cn("h-1.5 flex-1 rounded-full", i < current ? "bg-primary" : "bg-border")} />
          ))}
        </div>
      </div>
      <Button size="sm" disabled={busy} onClick={showSchemesNow}><ListChecks aria-hidden />{dict.chat.showNow}</Button>
    </div>
  );
}
