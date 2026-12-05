"use client";

import { Square, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDictionary } from "@/components/use-dictionary";
import { useApp, type Segment } from "@/lib/store";
import { speak, stopSpeaking } from "@/lib/voice";

interface Props {
  id: string;
  /** Text to read, or a function that loads it first. */
  getSegments: () => Segment[] | Promise<Segment[]>;
  /** What will be read, for screen readers. */
  about?: string;
  disabled?: boolean;
}

export function ListenButton({ id, getSegments, about, disabled }: Props) {
  const { dict } = useDictionary();
  const speaking = useApp((s) => s.speakingId === id);
  const label = speaking ? dict.chat.stop : dict.chat.listen;

  return (
    <Button
      variant="secondary"
      size="sm"
      disabled={disabled}
      aria-label={about ? `${label}: ${about}` : label}
      onClick={async () => {
        if (speaking) return stopSpeaking();
        const segments = await getSegments();
        if (segments.length > 0) void speak(id, segments);
      }}
    >
      {speaking ? <Square aria-hidden /> : <Volume2 aria-hidden />}
      {label}
    </Button>
  );
}
