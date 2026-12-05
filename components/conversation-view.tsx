"use client";

import { ListChecks, ShieldCheck } from "lucide-react";
import { useEffect, useRef } from "react";
import { Composer } from "@/components/composer";
import { ExamplePrompts } from "@/components/example-prompts";
import { ListenButton } from "@/components/listen-button";
import { QuestionCard } from "@/components/question-card";
import { QuestionProgress } from "@/components/question-progress";
import { Button } from "@/components/ui/button";
import { useDictionary } from "@/components/use-dictionary";
import { MAX_TOTAL_QUESTIONS } from "@/lib/config/questions";
import { fmt } from "@/lib/i18n/dictionary";
import { missingKey } from "@/lib/matcher/missing";
import { useApp, type Message } from "@/lib/store";

function AssistantMessage({ message, index }: { message: Extract<Message, { role: "assistant" }>; index: number }) {
  const { dict } = useDictionary();
  const announcesResults = useApp((s) => s.phase === "results" && index === s.messages.length - 1);
  return (
    <li data-index={index} className="mr-6 flex scroll-mt-2 flex-col items-start gap-3 rounded-xl rounded-bl-sm border bg-card p-4">
      <span className="sr-only">{dict.chat.assistant}:</span>
      {message.notice && (
        <p className="flex gap-2 text-possible-foreground">
          <ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0" />
          {message.notice}
        </p>
      )}
      {message.segments.map((segment, i) => (
        <p key={i} lang={segment.language}>{segment.text}</p>
      ))}
      <div className="flex flex-wrap gap-2">
        <ListenButton id={message.id} getSegments={() => message.segments} />
        {announcesResults && (
          <Button size="sm" className="xl:hidden" onClick={() => useApp.setState({ view: "schemes" })}>
            <ListChecks aria-hidden />
            {dict.chat.seeSchemes}
          </Button>
        )}
      </div>
    </li>
  );
}

export function ConversationView({ micAvailable }: { micAvailable: boolean }) {
  const { dict, language } = useDictionary();
  const messages = useApp((s) => s.messages);
  const questions = useApp((s) => s.questions);
  const partial = useApp((s) => s.partial);
  const activity = useApp((s) => s.activity);
  const collecting = useApp((s) => s.phase === "collecting");
  const end = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const started = messages.length > 0;
  const replied = activity === "idle" && messages.at(-1)?.role === "assistant";

  useEffect(() => {
    if (messages.length === 0 && activity === "idle") return;
    // A new reply is shown from its first line; its questions follow below.
    if (replied) list.current?.querySelector(`[data-index="${messages.length - 1}"]`)?.scrollIntoView({ block: "start" });
    else end.current?.scrollIntoView({ block: "end" });
  }, [messages.length, partial, activity, replied]);

  return (
    <>
      {collecting && started && <QuestionProgress className="border-b bg-card px-4 py-3" />}
      <div className="relative min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {!started && (
          <div className="mx-auto mb-4 flex max-w-2xl flex-col gap-4">
            <div className="mr-6 rounded-xl rounded-bl-sm border bg-card p-4" lang={language}>
              <h2 className="text-xl">{dict.hero.title}</h2>
              <p className="mt-1">{fmt(dict.chat.welcome, { max: MAX_TOTAL_QUESTIONS })}</p>
            </div>
            {/* Wide screens show the examples in the empty results area instead. */}
            {activity === "idle" && (
              <div className="xl:hidden">
                <p className="mb-2 font-semibold text-muted-foreground">{dict.hero.exampleLabel}</p>
                <ExamplePrompts />
              </div>
            )}
          </div>
        )}
        <ol ref={list} aria-label={dict.chat.label} aria-live="polite" className="mx-auto flex max-w-2xl flex-col gap-3">
          {messages.map((message, i) =>
            message.role === "assistant" ? (
              <AssistantMessage key={message.id} message={message} index={i} />
            ) : (
              <li key={message.id} className="ml-10 self-end rounded-xl rounded-br-sm bg-primary px-4 py-2.5 text-primary-foreground">
                <span className="sr-only">{dict.chat.you}:</span>
                {message.text}
              </li>
            ),
          )}
          {collecting && activity !== "processing" && questions.map((q) => (
            <li key={missingKey(q)} className="mr-6"><QuestionCard question={q} /></li>
          ))}
          {activity === "listening" && (
            <li className="ml-10 self-end rounded-xl rounded-br-sm border-2 border-dashed border-primary bg-card px-4 py-2.5">
              {partial || dict.mic.listening}
            </li>
          )}
          {activity === "processing" && (
            <li className="mr-6 self-start rounded-xl bg-muted px-4 py-2.5 text-muted-foreground">{dict.mic.processing}</li>
          )}
        </ol>
        <div ref={end} />
      </div>
      <Composer micAvailable={micAvailable} />
    </>
  );
}
