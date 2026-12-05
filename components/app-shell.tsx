"use client";

import { CircleAlert, Info, ListChecks, MessagesSquare, UserRound, X, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { ConversationView } from "@/components/conversation-view";
import { MicButton } from "@/components/mic-button";
import { ProfileCard } from "@/components/profile-card";
import { SchemeDrawer } from "@/components/scheme-drawer";
import { SchemeResults } from "@/components/scheme-results";
import { TopBar } from "@/components/top-bar";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useDictionary } from "@/components/use-dictionary";
import { useShortcuts } from "@/components/use-shortcuts";
import { isFullyTranslated } from "@/lib/i18n/dictionary";
import type { VoiceConfig } from "@/lib/server/env";
import { useApp, type View } from "@/lib/store";
import { sttProviders } from "@/lib/stt";
import { cn } from "@/lib/utils";
import { cancelListening, stopSpeaking } from "@/lib/voice";

/**
 * Wide screens (xl, 1280px) show details, conversation and schemes side by side. Tablets (md) switch
 * between conversation and schemes, with the details in a drawer. Phones have one tab for each.
 */

type SttState = "unknown" | "browser" | "openai" | "none";

function Banners({ stt }: { stt: SttState }) {
  const { dict, language } = useDictionary();
  const preferred = useApp((s) => s.config.sttProvider);
  const fellBack = useApp((s) => s.sttFallback);
  const noVoice = useApp((s) => s.noVoiceFor !== null);
  const degraded = useApp((s) => s.degraded);
  const error = useApp((s) => s.error);

  const notices = [
    stt === "none" && dict.banner.noStt,
    (fellBack || (stt === "openai" && preferred === "browser")) && dict.banner.browserSttMissing,
    noVoice && dict.banner.noVoice,
    degraded && dict.banner.basicMode,
    !isFullyTranslated(language) && dict.banner.partialTranslation,
  ].filter((notice) => typeof notice === "string");

  if (notices.length === 0 && !error) return null;
  return (
    <div className="mx-auto flex w-full max-w-[90rem] flex-col gap-2 px-4 py-2">
      {notices.length > 0 && (
        <Alert tone="warning" className="py-2 text-sm [&>svg]:mt-0">
          <Info aria-hidden />
          <div className="flex flex-col gap-1">{notices.map((notice) => <p key={notice}>{notice}</p>)}</div>
        </Alert>
      )}
      {error && (
        <Alert tone="error" className="py-2">
          <CircleAlert aria-hidden />
          <div className="flex min-w-0 flex-1 flex-col items-start gap-2 sm:flex-row sm:items-center">
            <p className="sm:flex-1">{dict.errors[error.code]}</p>
            {error.retry && <Button size="sm" onClick={error.retry}>{dict.errors.retry}</Button>}
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="-my-1 -mr-2 shrink-0"
            aria-label={dict.errors.dismiss}
            onClick={() => useApp.setState({ error: null })}
          >
            <X aria-hidden />
          </Button>
        </Alert>
      )}
    </div>
  );
}

const TAB_ICONS: Record<View, LucideIcon> = { talk: MessagesSquare, details: UserRound, schemes: ListChecks };
const ACTIVE_TAB = "border-geru bg-secondary text-secondary-foreground";

function Tab({ view, current, className }: { view: View; current: boolean; className?: string }) {
  const { dict } = useDictionary();
  const count = useApp((s) => (s.phase === "results" ? s.matches.filter((m) => m.status !== "not_eligible").length : 0));
  const Icon = TAB_ICONS[view];
  return (
    <button
      type="button"
      aria-current={current ? "page" : undefined}
      onClick={() => useApp.setState({ view })}
      className={cn(
        "flex min-h-14 flex-1 items-center justify-center gap-2 border-b-4 border-transparent px-2 text-sm font-semibold text-muted-foreground -outline-offset-3 md:min-h-12 md:text-base",
        current && ACTIVE_TAB,
        className,
      )}
    >
      <Icon aria-hidden className="size-6 shrink-0" />
      {dict.nav[view]}
      {view === "schemes" && count > 0 && (
        <span className="min-w-6 rounded-full bg-primary px-1.5 text-center text-sm text-primary-foreground">{count}</span>
      )}
    </button>
  );
}

/** Tablet only: the details open over the left side. */
function DetailsDrawer() {
  const { dict } = useDictionary();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    // Other widths show the details in the page itself.
    const tablet = window.matchMedia("(min-width: 48rem) and (max-width: 79.99rem)");
    const close = () => setOpen(false);
    tablet.addEventListener("change", close);
    return () => tablet.removeEventListener("change", close);
  }, []);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <Button
        variant="ghost"
        className="m-1 hidden md:inline-flex"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <UserRound aria-hidden />{dict.nav.details}
      </Button>
      <SheetContent side="left" title={dict.profile.title} closeLabel={dict.top.close} className="max-w-96">
        <ProfileCard titled={false} />
      </SheetContent>
    </Sheet>
  );
}

export function AppShell({ config }: { config: VoiceConfig }) {
  const { dict, language } = useDictionary();
  const view = useApp((s) => s.view);
  const phase = useApp((s) => s.phase);
  const fellBack = useApp((s) => s.sttFallback);
  // What the browser supports is only known after hydration.
  const [stt, setStt] = useState<SttState>("unknown");
  const micAvailable = stt === "browser" || stt === "openai";

  useShortcuts(micAvailable);

  useEffect(() => {
    useApp.setState({ config });
    setStt(sttProviders(config, language)[0]?.id ?? "none");
    document.documentElement.lang = language;
  }, [config, language, fellBack]);

  useEffect(() => {
    // Never keep listening or talking after the person has left the page.
    const onVisibilityChange = () => {
      if (document.visibilityState !== "hidden") return;
      cancelListening();
      stopSpeaking();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-card focus:p-3">
        {dict.app.skipToContent}
      </a>
      <TopBar />
      <Banners stt={stt} />
      <nav
        aria-label={dict.nav.label}
        className="order-last flex border-t bg-card md:order-none md:border-t-0 md:border-b xl:hidden"
      >
        <DetailsDrawer />
        {/* Tablets have no details tab, so there `details` falls back to the conversation. */}
        <Tab
          view="talk"
          current={view === "talk"}
          className={view === "details" ? "md:border-geru md:bg-secondary md:text-secondary-foreground" : undefined}
        />
        <Tab view="details" current={view === "details"} className="md:hidden" />
        <Tab view="schemes" current={view === "schemes"} />
      </nav>

      <main
        id="main"
        tabIndex={-1}
        className="mx-auto flex min-h-0 w-full max-w-[90rem] flex-1 xl:grid xl:grid-cols-[20rem_25rem_minmax(0,1fr)] xl:grid-rows-[minmax(0,1fr)] xl:border-x"
      >
        {/* `relative` keeps screen-reader-only text inside each scroll area. */}
        <section
          aria-label={dict.nav.details}
          className={cn("relative w-full overflow-y-auto px-4 py-4 md:hidden xl:block xl:bg-card", view !== "details" && "hidden")}
        >
          <ProfileCard />
        </section>
        <section
          aria-label={dict.nav.talk}
          className={cn(
            "min-h-0 w-full min-w-0 flex-col xl:flex xl:border-x",
            view === "talk" && "flex",
            view === "details" && "hidden md:flex",
            view === "schemes" && "hidden",
          )}
        >
          <ConversationView micAvailable={micAvailable} />
        </section>
        {/* `key` starts the results at the top. */}
        <section
          key={phase}
          aria-label={dict.nav.schemes}
          className={cn(
            "relative w-full min-w-0 overflow-y-auto px-4 py-4 max-md:pb-24 xl:block xl:px-6",
            view !== "schemes" && "hidden",
          )}
        >
          <SchemeResults />
        </section>
      </main>

      {/* Phones keep the microphone in reach on every tab. */}
      {view !== "talk" && (
        <MicButton disabled={!micAvailable} className="absolute right-4 bottom-18 z-30 rounded-full shadow-lg md:hidden" />
      )}
      <SchemeDrawer />
    </div>
  );
}
