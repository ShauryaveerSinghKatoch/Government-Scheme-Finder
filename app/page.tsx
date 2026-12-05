import { AppShell } from "@/components/app-shell";
import { voiceConfig } from "@/lib/server/env";

/** Provider settings come from the environment at request time, not at build time. */
export const dynamic = "force-dynamic";

export default function Home() {
  return <AppShell config={voiceConfig()} />;
}
