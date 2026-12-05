"use client";

import { useEffect } from "react";
import { toggleMic } from "@/lib/conversation";
import { useApp } from "@/lib/store";
import { stopSpeaking } from "@/lib/voice";

export const COMPOSER_ID = "message";

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/** Ctrl+M: microphone. Esc: stop the voice. "/": type a message. */
export function useShortcuts(micAvailable: boolean): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (useApp.getState().speakingId !== null) stopSpeaking();
        return;
      }
      // Keys pressed inside a drawer or dialog belong to it.
      if (event.repeat || document.querySelector('[role="dialog"]')) return;
      if (event.ctrlKey && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "m") {
        event.preventDefault();
        if (micAvailable) toggleMic();
      } else if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !isTyping(event.target)) {
        event.preventDefault();
        useApp.setState({ view: "talk" });
        // The box may have been hidden until this moment.
        requestAnimationFrame(() => document.getElementById(COMPOSER_ID)?.focus());
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [micAvailable]);
}
