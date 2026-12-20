export interface ApiResult {
  ok: boolean;
  errorCode?: string;
  message?: string;
  data?: Record<string, unknown>;
}

export function parseRpcResult(raw: unknown): ApiResult {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, errorCode: 'NO_RESPONSE', message: 'No response from server.' };
  }
  const r = raw as Record<string, unknown>;
  return {
    ok: r['ok'] === true,
    errorCode: typeof r['errorCode'] === 'string' ? r['errorCode'] : undefined,
    message: typeof r['message'] === 'string' ? r['message'] : undefined,
    data: r['data'] as Record<string, unknown> | undefined,
  };
}

export function friendlyError(r: ApiResult): string {
  if (r.ok) return '';
  const map: Record<string, string> = {
    UNIT_ALREADY_CLAIMED: 'Someone else just claimed this unit — please pick another.',
    INSUFFICIENT_STOCK: 'Not enough stock at that collection point.',
    TRANSPORT_CAP_EXCEEDED: 'You have reached your carry limit for this transport mode.',
    UNIT_NOT_FOUND: 'This unit no longer exists.',
    INVALID_TRANSITION: 'This unit has already changed state.',
    FORBIDDEN: 'You are not allowed to do that.',
    VALIDATION_ERROR: 'Request was incomplete — please try again.',
  };
  return map[r.errorCode ?? ''] ?? r.message ?? 'Something went wrong.';
}
