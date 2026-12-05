import { redact } from "@/lib/redaction";
import { sttProviders, type SttSession, type STTProvider } from "@/lib/stt";
import { ttsProviders, type TtsPlayback } from "@/lib/tts";
import { useApp, type Segment } from "./store";

/** Connects the speech providers to the store. Only one thing listens or speaks at a time. */

let session: SttSession | null = null;
let playback: TtsPlayback | null = null;
let speakTicket = 0;

export function stopSpeaking(): void {
  speakTicket++;
  playback?.stop();
  playback = null;
  useApp.setState({ speakingId: null });
}

/** Reads the segments in order, moving to the next provider if one fails. */
export async function speak(id: string, segments: readonly Segment[]): Promise<void> {
  stopSpeaking();
  const ticket = speakTicket;
  useApp.setState({ speakingId: id });

  for (const segment of segments) {
    if (!segment.text.trim()) continue;
    const providers = await ttsProviders(useApp.getState().config, segment.language);
    let spoken = false;
    for (const provider of providers) {
      if (ticket !== speakTicket) return;
      spoken = await new Promise<boolean>((resolve) => {
        playback = provider.speak(segment.text, segment.language, {
          onEnd: () => resolve(true),
          onError: () => resolve(false),
        });
      });
      if (spoken) break;
    }
    if (ticket !== speakTicket) return;
    if (!spoken) useApp.setState({ noVoiceFor: segment.language });
  }
  if (ticket === speakTicket) stopSpeaking();
}

export function cancelListening(): void {
  session?.cancel();
  session = null;
  if (useApp.getState().activity === "listening") useApp.setState({ activity: "idle", partial: "" });
}

export function stopListening(): void {
  session?.stop();
}

export function startListening(onTranscript: (text: string) => void): void {
  const { config, language, activity } = useApp.getState();
  if (activity !== "idle") return;
  stopSpeaking();
  const providers = sttProviders(config, language);

  const tryProvider = (provider: STTProvider | undefined, rest: STTProvider[]) => {
    if (!provider) {
      useApp.setState({ activity: "idle", error: { code: "NOT_CONFIGURED", retry: null } });
      return;
    }
    useApp.setState({ activity: "listening", partial: "", error: null });
    session = provider.start(language, {
      // Redacted here too, so a private number is never left on the screen.
      onPartial: (text) => useApp.setState({ partial: redact(text).text }),
      onProcessing: () => useApp.setState({ activity: "processing" }),
      onResult: (text) => {
        session = null;
        useApp.setState({ activity: "idle", partial: "", voiceMode: true });
        onTranscript(text);
      },
      onError: (code, useFallback) => {
        session = null;
        if (useFallback && rest.length > 0) {
          useApp.setState({ sttFallback: true });
          tryProvider(rest[0], rest.slice(1));
          return;
        }
        useApp.setState({ activity: "idle", partial: "", error: { code, retry: null } });
      },
    });
  };
  tryProvider(providers[0], providers.slice(1));
}
