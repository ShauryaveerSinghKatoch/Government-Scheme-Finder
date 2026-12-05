import { localize } from "@/lib/i18n/describe";
import type { Dictionary } from "@/lib/i18n/dictionary";
import type { Language } from "@/lib/i18n/languages";
import type { SchemeMatch } from "@/lib/matcher/types";

const MAX_SHARED = 5;

/** Names, benefits and links only: nothing about the person is ever put in shared text. */
export function shareText(matches: readonly SchemeMatch[], language: Language, dict: Dictionary): string {
  const items = matches.slice(0, MAX_SHARED).map(({ scheme }, i) =>
    [
      `${i + 1}. *${localize(scheme.name, language)}*`,
      scheme.benefits[0] && localize(scheme.benefits[0], language),
      scheme.applicationUrl,
    ]
      .filter(Boolean)
      .join("\n"),
  );
  return [dict.share.intro, ...items, dict.share.outro].join("\n\n");
}

export function whatsAppUrl(matches: readonly SchemeMatch[], language: Language, dict: Dictionary): string {
  return `https://wa.me/?text=${encodeURIComponent(shareText(matches, language, dict))}`;
}
