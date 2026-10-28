export type ErrorCode = 'bad_request' | 'unauthorized' | 'forbidden' | 'not_found' | 'conflict' | 'too_many_requests' | 'unsupported' | 'internal';

export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
    readonly retryAfter?: number,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const badRequest = (message: string, details?: unknown) => new AppError(400, 'bad_request', message, details);
export const unauthorized = (message = 'Please sign in.') => new AppError(401, 'unauthorized', message);
export const forbidden = (message = 'You do not have access to this.') => new AppError(403, 'forbidden', message);
export const notFound = (what = 'Not found') => new AppError(404, 'not_found', what);
export const conflict = (message: string) => new AppError(409, 'conflict', message);
export const tooManyRequests = (retryAfter: number) => new AppError(429, 'too_many_requests', 'Too many requests. Please slow down.', undefined, retryAfter);

interface PgLikeError {
  code?: string;
  constraint?: string;
  message: string;
}

const isPgError = (e: unknown): e is PgLikeError => typeof e === 'object' && e !== null && 'code' in e && typeof (e as PgLikeError).code === 'string';

const CONSTRAINT_MESSAGES: Record<string, string> = {
  invoices_user_number_key: 'That invoice number is already used.',
  invoices_public_token_key: 'That payment link is already in use.',
  users_email_key: 'That email is already registered to a different Google account.',
  invoices_due_after_issue: 'The due date cannot be before the issue date.',
  invoices_customer_owner_fk: 'That customer does not belong to your account.',
  customers_gstin_check: 'GSTIN is not in a valid format.',
  businesses_gstin_check: 'GSTIN is not in a valid format.',
};

/** Turns database constraint violations into clear 4xx errors; anything else is left alone. */
export function translateDbError(error: unknown): unknown {
  if (!isPgError(error)) return error;
  const known = error.constraint ? CONSTRAINT_MESSAGES[error.constraint] : undefined;
  switch (error.code) {
    case '23505':
      return conflict(known ?? 'That value is already in use.');
    case '23503':
      return conflict(known ?? 'That record is referenced by something else.');
    case '23514':
    case '23502':
      return badRequest(known ?? 'A value is not allowed.');
    default:
      return error;
  }
}
