export const UNIT_NOT_FOUND = 'UNIT_NOT_FOUND';
export const UNIT_ALREADY_CLAIMED = 'UNIT_ALREADY_CLAIMED';
export const INSUFFICIENT_STOCK = 'INSUFFICIENT_STOCK';
export const TRANSPORT_CAP_EXCEEDED = 'TRANSPORT_CAP_EXCEEDED';
export const INVALID_TRANSITION = 'INVALID_TRANSITION';
export const FORBIDDEN = 'FORBIDDEN';
export const VALIDATION_ERROR = 'VALIDATION_ERROR';
export const INTERNAL = 'INTERNAL';

export const ERROR_CODES = [
  UNIT_NOT_FOUND, UNIT_ALREADY_CLAIMED, INSUFFICIENT_STOCK, TRANSPORT_CAP_EXCEEDED,
  INVALID_TRANSITION, FORBIDDEN, VALIDATION_ERROR, INTERNAL,
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

const DEFAULT_MESSAGES: Record<ErrorCode, string> = {
  [UNIT_NOT_FOUND]: 'That need unit no longer exists.',
  [UNIT_ALREADY_CLAIMED]: 'Another volunteer just claimed this unit. Pick a different one.',
  [INSUFFICIENT_STOCK]: 'The collection point does not have enough stock for this unit.',
  [TRANSPORT_CAP_EXCEEDED]: 'You are already carrying the maximum active claims for this transport mode.',
  [INVALID_TRANSITION]: 'This unit is no longer in the expected state.',
  [FORBIDDEN]: 'You are not allowed to perform this action.',
  [VALIDATION_ERROR]: 'The request was malformed.',
  [INTERNAL]: 'Something went wrong. Please try again.',
};

export interface ActionResult {
  ok: boolean;
  errorCode?: string;
  message?: string;
  data?: Record<string, unknown>;
}

export function okResult(data?: Record<string, unknown>): ActionResult {
  return data === undefined ? { ok: true } : { ok: true, data };
}

export function failResult(code: ErrorCode, message?: string): ActionResult {
  const trimmedCode = (code ?? '').trim();
  const safeCode: ErrorCode = (ERROR_CODES as readonly string[]).includes(trimmedCode)
    ? (trimmedCode as ErrorCode) : INTERNAL;
  const trimmedMessage = (message ?? '').trim();
  const safeMessage = trimmedMessage.length > 0 ? trimmedMessage : DEFAULT_MESSAGES[safeCode];
  return { ok: false, errorCode: safeCode, message: safeMessage };
}

export function defaultMessage(code: ErrorCode): string {
  return DEFAULT_MESSAGES[code];
}

function reasonCode(reason: unknown): string {
  if (typeof reason === 'string') return reason;
  if (reason !== null && typeof reason === 'object') {
    const c = reason as { Code?: unknown; code?: unknown };
    const code = c.Code ?? c.code;
    if (typeof code === 'string') return code;
  }
  return '';
}

export function classifyClaimCancellation(
  cancellationReasons: Array<unknown> | undefined | null,
): ErrorCode | null {
  const reasons = Array.isArray(cancellationReasons) ? cancellationReasons : [];
  const failed = (i: number) => reasonCode(reasons[i]) === 'ConditionalCheckFailed';
  if (failed(0)) return UNIT_ALREADY_CLAIMED;
  if (failed(1)) return INSUFFICIENT_STOCK;
  return null;
}

export function toActionResult(outcome: ActionResult): ActionResult {
  const sanitized = sanitize(outcome);
  return isActionResult(sanitized) ? sanitized : failResult(INTERNAL);
}

function sanitize(value: unknown): unknown {
  if (value === undefined || value === null || typeof value === 'boolean' || typeof value === 'number') return value ?? null;
  if (typeof value === 'string') return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(sanitize);
  if (typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') return String(value);
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (entry === undefined) continue;
      out[key] = sanitize(entry);
    }
    return out;
  }
  return null;
}

export function isActionResult(value: unknown): value is ActionResult {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const c = value as Record<string, unknown>;
  if (typeof c.ok !== 'boolean') return false;
  if (c.errorCode !== undefined && typeof c.errorCode !== 'string') return false;
  if (c.message !== undefined && typeof c.message !== 'string') return false;
  if (c.data !== undefined && (c.data === null || typeof c.data !== 'object' || Array.isArray(c.data))) return false;
  return true;
}
