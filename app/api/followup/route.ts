import { writeFollowups } from "@/lib/llm/followup";
import { redactDeep } from "@/lib/redaction";
import { followupRequestSchema, type FollowupResponse } from "@/lib/schemas/api";
import { apiRoute, readJson } from "@/lib/server/http";

export const runtime = "nodejs";
export const maxDuration = 60;

export const POST = apiRoute("followup", 30, async (req) => {
  const { profile, missingFields, language } = await readJson(req, followupRequestSchema);
  const response: FollowupResponse = {
    questions: await writeFollowups(redactDeep(profile), missingFields, language),
  };
  return Response.json(response);
});
