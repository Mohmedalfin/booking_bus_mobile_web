// Stable error codes from architecture §6. Clients branch on `code`, never on `message`.
export const ERROR_STATUS = {
  INVALID_JSON: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  PROFILE_NOT_PROVISIONED: 403,
  ACCOUNT_DISABLED: 403,
  NOT_FOUND: 404,
  SCHEDULE_CONFLICT: 409,
  VERSION_CONFLICT: 409,
  IDEMPOTENCY_CONFLICT: 409,
  DUPLICATE_KEY: 409,
  ROLE_CONFLICT: 409,
  PRICE_CHANGED: 409,
  RESOURCE_CHANGED: 409,
  HOLD_EXPIRED: 409,
  INVALID_TRANSITION: 409,
  INVOICE_NOT_PAYABLE: 409,
  PAYMENT_IN_PROGRESS: 409,
  PAYMENT_METHOD_DISABLED: 409,
  PROOF_ALREADY_PENDING: 409,
  PROOF_LIMIT_REACHED: 409,
  PROOF_NOT_PENDING: 409,
  FILE_TOO_LARGE: 413,
  UNSUPPORTED_FILE_TYPE: 422,
  PROOF_AMOUNT_MISMATCH: 422,
  PAYLOAD_TOO_LARGE: 413,
  VALIDATION_ERROR: 422,
  INVALID_AMOUNT: 422,
  INVALID_INTERVAL: 422,
  POLICY_NOT_CONFIGURED: 422,
  REPORT_TOO_LARGE: 422,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
  DATABASE_UNAVAILABLE: 503,
  DEPENDENCY_UNAVAILABLE: 503,
  PROVIDER_UNAVAILABLE: 503,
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
