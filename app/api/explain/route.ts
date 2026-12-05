import { getSchemeRepository } from "@/lib/data/scheme-repository";
import { explainMatches } from "@/lib/llm/explain";
import { matchSchemes } from "@/lib/matcher";
import { redactDeep } from "@/lib/redaction";
import { explainRequestSchema } from "@/lib/schemas/api";
import { apiRoute, readJson } from "@/lib/server/http";

export const runtime = "nodejs";
export const maxDuration = 60;

export const POST = apiRoute("explain", 20, async (req) => {
  const body = await readJson(req, explainRequestSchema);
  const profile = redactDeep(body.profile);
  const schemes = await getSchemeRepository().getByIds([...new Set(body.schemeIds)]);
  // Matches are recomputed here: the model only ever explains what the rule engine decided.
  const matches = matchSchemes(profile, schemes).filter((m) => m.status !== "not_eligible");
  return Response.json(await explainMatches(profile, matches, body.language));
});
