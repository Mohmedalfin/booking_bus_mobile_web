// Kode error stabil (dokumen 03 §6). Klien bercabang pada `code`, bukan `message`.
export const ERROR_STATUS = {
  INVALID_JSON: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  PROFILE_NOT_PROVISIONED: 403,
  ACCOUNT_DISABLED: 403,
  // 403 (bukan 401) agar klien tidak mengira sesi login berakhir.
  APP_CHECK_FAILED: 403,
  NOT_FOUND: 404,
  SCHEDULE_CONFLICT: 409,
  VERSION_CONFLICT: 409,
  DUPLICATE_KEY: 409,
  ROLE_CONFLICT: 409,
  PRICE_CHANGED: 409,
  INVALID_TRANSITION: 409,
  RESOURCE_INACTIVE: 409,
  PAYMENT_ALREADY_DECIDED: 409,
  PAYMENT_PENDING_EXISTS: 409,
  PAYLOAD_TOO_LARGE: 413,
  FILE_TOO_LARGE: 413,
  UNSUPPORTED_FILE_TYPE: 422,
  VALIDATION_ERROR: 422,
  INVALID_DATE_RANGE: 422,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
  DATABASE_UNAVAILABLE: 503,
  DEPENDENCY_UNAVAILABLE: 503,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly details?: unknown;

  constructor(code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.details = details;
  }

  get status(): number {
    return ERROR_STATUS[this.code];
  }
}
