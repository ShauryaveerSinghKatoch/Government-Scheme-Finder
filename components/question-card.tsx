"use client";

import { useState } from "react";
import { FieldEditor } from "@/components/field-editor";
import { ListenButton } from "@/components/listen-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDictionary } from "@/components/use-dictionary";
import { MAX_TOTAL_QUESTIONS } from "@/lib/config/questions";
import { answerQuestion, declineQuestion, submitText } from "@/lib/conversation";
import { formatValue, quickOptions } from "@/lib/i18n/describe";
import { fmt } from "@/lib/i18n/dictionary";
import { missingKey } from "@/lib/matcher/missing";
import { MAX_TRANSCRIPT_CHARS, type FollowupQuestion } from "@/lib/schemas/api";
import { useApp } from "@/lib/store";

/** More options than this are easier to scan in a picker than as buttons. */
const MAX_BUTTONS = 8;

function FamilyAnswer() {
  const { dict } = useDictionary();
  const [text, setText] = useState("");
  return (
    <form
      className="flex gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (text.trim()) submitText(text);
      }}
    >
      <Input
        value={text}
        maxLength={MAX_TRANSCRIPT_CHARS}
        aria-label={dict.chat.answerHere}
        placeholder={dict.chat.answerHere}
        onChange={(event) => setText(event.target.value)}
      />
      <Button type="submit" disabled={!text.trim()}>{dict.profile.save}</Button>
    </form>
  );
}

/** One question with the quickest way to answer it. Speaking or typing in the chat works too. */
export function QuestionCard({ question, autoFocus = false }: { question: FollowupQuestion; autoFocus?: boolean }) {
  const { dict } = useDictionary();
  const number = useApp((s) => (s.phase === "collecting" ? s.asked.indexOf(missingKey(question)) + 1 : 0));
  const busy = useApp((s) => s.activity === "processing");
  const { field } = question;
  const options = quickOptions(dict, field);
  const asButtons = options !== null && options.length <= MAX_BUTTONS;

  return (
    <fieldset disabled={busy} className="flex min-w-0 flex-col gap-3 rounded-xl border border-l-8 border-l-geru bg-card p-4">
      <legend className="sr-only">{fmt(dict.chat.answerAbout, { question: question.text })}</legend>
      <div>
        {number > 0 && (
          <p className="text-sm font-semibold text-muted-foreground">
            {fmt(dict.chat.progress, { n: number, max: MAX_TOTAL_QUESTIONS })}
          </p>
        )}
        <p className="text-lg font-semibold xl:text-base" lang={question.language}>{question.text}</p>
      </div>
      {asButtons && (
        <div className="flex flex-wrap gap-2">
          {options.map((option) => (
            <Button
              key={String(option.value)}
              variant="outline"
              size="sm"
              onClick={() => answerQuestion(question, option.value, option.label)}
            >
              {option.label}
            </Button>
          ))}
        </div>
      )}
      {!asButtons &&
        (field === "familyMembers" ? (
          <FamilyAnswer />
        ) : (
          <FieldEditor
            field={field}
            value={null}
            autoFocus={autoFocus}
            onSave={(value) => value !== null && answerQuestion(question, value, formatValue(dict, field, value))}
          />
        ))}
      <div className="flex flex-wrap gap-2">
        <ListenButton id={`q-${missingKey(question)}`} about={question.text} getSegments={() => [question]} />
        <Button variant="ghost" size="sm" onClick={() => declineQuestion(question)}>{dict.chat.dontKnow}</Button>
      </div>
    </fieldset>
  );
}
