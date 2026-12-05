"use client";

import { SendHorizontal } from "lucide-react";
import { useState } from "react";
import { MicButton, useMicState } from "@/components/mic-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDictionary } from "@/components/use-dictionary";
import { COMPOSER_ID } from "@/components/use-shortcuts";
import { submitText } from "@/lib/conversation";
import { MAX_TRANSCRIPT_CHARS } from "@/lib/schemas/api";
import { useApp } from "@/lib/store";

/** The bar at the bottom of the conversation: microphone, text box and send button. */
export function Composer({ micAvailable }: { micAvailable: boolean }) {
  const { dict } = useDictionary();
  const { label } = useMicState();
  const busy = useApp((s) => s.activity === "processing");
  const [text, setText] = useState("");

  return (
    <div className="border-t bg-card px-4 py-3">
      <p aria-live="polite" className="pb-2 text-sm font-semibold text-muted-foreground">{label}</p>
      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!text.trim() || busy) return;
          useApp.setState({ voiceMode: false });
          submitText(text);
          setText("");
        }}
      >
        <MicButton disabled={!micAvailable} />
        <Input
          id={COMPOSER_ID}
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={MAX_TRANSCRIPT_CHARS}
          placeholder={dict.composer.placeholder}
          aria-label={dict.composer.label}
          aria-keyshortcuts="/"
          autoComplete="off"
          enterKeyHint="send"
        />
        <Button type="submit" size="icon" disabled={busy || !text.trim()} aria-label={dict.composer.send} className="shrink-0">
          <SendHorizontal aria-hidden />
        </Button>
      </form>
    </div>
  );
}
