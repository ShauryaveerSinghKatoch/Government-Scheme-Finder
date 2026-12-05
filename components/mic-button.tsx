"use client";

import { LoaderCircle, Mic, Square, Volume2 } from "lucide-react";
import { useDictionary } from "@/components/use-dictionary";
import { toggleMic } from "@/lib/conversation";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";

/** What the microphone is doing, in words, icon and colour, so nothing depends on colour alone. */
export function useMicState() {
  const { dict } = useDictionary();
  const activity = useApp((s) => s.activity);
  const speaking = useApp((s) => s.speakingId !== null);
  const state = activity !== "idle" ? activity : speaking ? "speaking" : "idle";
  return {
    state,
    ...{
      idle: { Icon: Mic, label: dict.mic.start, aria: dict.mic.startAria, color: "bg-primary hover:bg-primary-deep" },
      listening: { Icon: Square, label: dict.mic.stop, aria: dict.mic.stopAria, color: "bg-geru" },
      processing: { Icon: LoaderCircle, label: dict.mic.processing, aria: dict.mic.processing, color: "bg-muted-foreground" },
      speaking: { Icon: Volume2, label: dict.mic.speaking, aria: dict.mic.stopSpeakingAria, color: "bg-strong-foreground" },
    }[state],
  };
}

export function MicButton({ disabled, className }: { disabled: boolean; className?: string }) {
  const { state, Icon, aria, color } = useMicState();
  return (
    <span className={cn("relative inline-flex size-14 shrink-0 xl:size-11", className)}>
      {state === "listening" && <span aria-hidden className="absolute inset-0 animate-ripple rounded-full bg-geru" />}
      <button
        type="button"
        onClick={toggleMic}
        disabled={disabled || state === "processing"}
        aria-label={aria}
        aria-keyshortcuts="Control+M"
        className={cn("relative flex size-full items-center justify-center rounded-full text-white transition-colors disabled:opacity-60", color)}
      >
        <Icon aria-hidden strokeWidth={2.2} className={cn("size-1/2", state === "processing" && "animate-spin")} />
      </button>
    </span>
  );
}
