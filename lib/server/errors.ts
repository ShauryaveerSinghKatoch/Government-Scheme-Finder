import type { ErrorCode } from "@/lib/i18n/dictionary";

const STATUS: Partial<Record<ErrorCode, number>> = {
  BAD_REQUEST: 400,
  TEXT_TOO_LONG: 413,
  AUDIO_TOO_LARGE: 413,
  AUDIO_UNSUPPORTED: 415,
  AUDIO_EMPTY: 422,
  RATE_LIMITED: 429,
  SERVICE_BUSY: 503,
  NOT_CONFIGURED: 503,
  FORBIDDEN: 403,
  INTERNAL: 500,
};

/** An error with a code the UI can translate. `detail` is for logs and must not contain user data. */
export class AppError extends Error {
  readonly status: number;
  constructor(readonly code: ErrorCode, readonly detail?: string, readonly retryAfterSeconds?: number) {
    super(detail ?? code);
    this.name = "AppError";
    this.status = STATUS[code] ?? 500;
  }
}
