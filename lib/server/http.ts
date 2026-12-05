import "server-only";
import type { z } from "zod";
import { getDictionary, type ErrorCode } from "@/lib/i18n/dictionary";
import { DEFAULT_LANGUAGE, isLanguage, type Language } from "@/lib/i18n/languages";
import type { ApiErrorBody } from "@/lib/schemas/api";
import { env } from "./env";
import { AppError } from "./errors";
import { rateLimiter } from "./rate-limit";

const WINDOW_MS = 60_000;
const MAX_JSON_BYTES = 64 * 1024;

/**
 * Client address for rate limiting. Entries a client adds to X-Forwarded-For itself sit on the
 * left, so we count from the right by the number of proxies we run.
 */
export function clientIp(headers: Headers, hops = env.trustedProxyHops): string {
  if (hops === 0) return "shared";
  const chain = (headers.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return chain[Math.max(0, chain.length - hops)] ?? "unknown";
}

/** Browsers send Origin on every POST; this stops other sites from spending our API budget. */
function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Reads a body without ever buffering more than `maxBytes`, whatever Content-Length claims. */
export async function readLimited(req: Request, maxBytes: number, tooLarge: ErrorCode): Promise<Uint8Array<ArrayBuffer>> {
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) throw new AppError(tooLarge);
  const reader = req.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new AppError(tooLarge);
    }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

export async function readJson<T extends z.ZodType>(req: Request, schema: T): Promise<z.output<T>> {
  const bytes = await readLimited(req, MAX_JSON_BYTES, "TEXT_TOO_LONG");
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new AppError("BAD_REQUEST", "invalid JSON");
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    // Paths only: the values may be personal.
    const paths = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}:${i.code}`);
    throw new AppError("BAD_REQUEST", paths.join(", "));
  }
  return parsed.data;
}

function errorResponse(error: unknown, route: string, language: Language): Response {
  const app = error instanceof AppError ? error : new AppError("INTERNAL", error instanceof Error ? error.name : "unknown");
  if (app.status >= 500) console.error(`[api/${route}] ${app.code}${app.detail ? `: ${app.detail}` : ""}`);
  const body: ApiErrorBody = { error: { code: app.code, message: getDictionary(language).errors[app.code] } };
  const headers: Record<string, string> = { "Cache-Control": "no-store" };
  if (app.retryAfterSeconds) headers["Retry-After"] = String(app.retryAfterSeconds);
  return Response.json(body, { status: app.status, headers });
}

/** Wraps a POST handler with the origin check, rate limit and localized error responses. */
export function apiRoute(
  route: string,
  requestsPerMinute: number,
  handler: (req: Request) => Promise<Response>,
): (req: Request) => Promise<Response> {
  return async (req) => {
    const header = req.headers.get("x-app-language");
    const language = isLanguage(header) ? header : DEFAULT_LANGUAGE;
    try {
      if (!isSameOrigin(req)) throw new AppError("FORBIDDEN");
      const limit = await rateLimiter.check(`${route}:${clientIp(req.headers)}`, requestsPerMinute, WINDOW_MS);
      if (!limit.allowed) throw new AppError("RATE_LIMITED", undefined, limit.retryAfterSeconds);
      const res = await handler(req);
      // Responses describe one person and must never be cached.
      res.headers.set("Cache-Control", "no-store");
      return res;
    } catch (error) {
      return errorResponse(error, route, language);
    }
  };
}
