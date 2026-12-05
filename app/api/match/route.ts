import { getSchemeRepository } from "@/lib/data/scheme-repository";
import { matchSchemes } from "@/lib/matcher";
import { planNext, refineFields } from "@/lib/questions/plan";
import { matchRequestSchema, type MatchResponse } from "@/lib/schemas/api";
import { apiRoute, readJson } from "@/lib/server/http";

export const runtime = "nodejs";

export const POST = apiRoute("match", 60, async (req) => {
  const { profile, phase, asked, declined, familyMentioned } = await readJson(req, matchRequestSchema);
  const schemes = await getSchemeRepository().list();
  const response: MatchResponse = {
    matches: matchSchemes(profile, schemes),
    plan: planNext({ profile, schemes, phase, asked, familyMentioned }),
    refine: refineFields(profile, schemes, declined),
  };
  return Response.json(response);
});
