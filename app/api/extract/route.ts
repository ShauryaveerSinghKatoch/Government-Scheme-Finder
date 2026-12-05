import { extractFacts } from "@/lib/llm/extract";
import { mergeProfile } from "@/lib/profile/merge";
import { redact, redactDeep } from "@/lib/redaction";
import { extractRequestSchema, type ExtractResponse } from "@/lib/schemas/api";
import { emptyProfile } from "@/lib/schemas/profile";
import { apiRoute, readJson } from "@/lib/server/http";

export const runtime = "nodejs";
export const maxDuration = 60;

export const POST = apiRoute("extract", 20, async (req) => {
  const body = await readJson(req, extractRequestSchema);
  // The client redacts too, but the server never relies on that.
  const transcript = redact(body.transcript).text;
  const existing = redactDeep(body.existingProfile ?? emptyProfile());

  const { extraction, degraded } = await extractFacts({
    transcript, language: body.language, profile: existing, asked: body.asked,
  });
  const profile = redactDeep(
    mergeProfile(existing, extraction, {
      answeredFields: body.asked.filter((a) => a.subjectId === "self").map((a) => a.field),
    }),
  );
  const response: ExtractResponse = {
    profile,
    understood: JSON.stringify(profile) !== JSON.stringify(existing),
    degraded,
  };
  return Response.json(response);
});
