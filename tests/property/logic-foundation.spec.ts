import { describe, expect, it } from 'vitest';
import {
  CLAIM_TTL_MS, ITEM_TYPES, TRANSPORT_CAPS, TRANSPORT_MODES, UNIT_QUANTITY, isTransportCapExceeded,
} from '@logic/caps';
import {
  ERROR_CODES, INSUFFICIENT_STOCK, INTERNAL, UNIT_ALREADY_CLAIMED,
  classifyClaimCancellation, failResult, isActionResult, okResult, toActionResult,
} from '@logic/errors';
import { availableField, deliveredField, itemPlural, reservedField, type NeedUnitRecord } from '@logic/types';

describe('logic/caps constants', () => {
  it('exposes fixed unit quantities and transport caps', () => {
    expect(UNIT_QUANTITY).toEqual({ blanket: 10, jacket: 5 });
    expect(TRANSPORT_CAPS).toEqual({ foot: 5, bike: 15, car: 50 });
    expect(CLAIM_TTL_MS).toBe(30 * 60 * 1000);
    expect([...TRANSPORT_MODES]).toEqual(['foot', 'bike', 'car']);
    expect([...ITEM_TYPES]).toEqual(['blanket', 'jacket']);
  });

  it('blocks a claim exactly when active claims reach the mode cap', () => {
    expect(isTransportCapExceeded('foot', 4)).toBe(false);
    expect(isTransportCapExceeded('foot', 5)).toBe(true);
    expect(isTransportCapExceeded('bike', 14)).toBe(false);
    expect(isTransportCapExceeded('bike', 15)).toBe(true);
    expect(isTransportCapExceeded('car', 49)).toBe(false);
    expect(isTransportCapExceeded('car', 50)).toBe(true);
  });
});

describe('logic/errors taxonomy', () => {
  it('lists exactly the eight documented error codes', () => {
    expect([...ERROR_CODES]).toEqual([
      'UNIT_NOT_FOUND', 'UNIT_ALREADY_CLAIMED', 'INSUFFICIENT_STOCK',
      'TRANSPORT_CAP_EXCEEDED', 'INVALID_TRANSITION', 'FORBIDDEN', 'VALIDATION_ERROR', 'INTERNAL',
    ]);
  });

  it('builds ok results with and without data', () => {
    expect(okResult()).toEqual({ ok: true });
    expect(okResult({ unitId: 'u1' })).toEqual({ ok: true, data: { unitId: 'u1' } });
  });

  it('guarantees non-empty errorCode and message on failures', () => {
    const result = failResult(UNIT_ALREADY_CLAIMED, '');
    expect(result.ok).toBe(false);
    expect(result.errorCode).toBe('UNIT_ALREADY_CLAIMED');
    expect((result.message ?? '').length).toBeGreaterThan(0);
    const fallback = failResult('' as never, '   ');
    expect(fallback.errorCode).toBe(INTERNAL);
    expect((fallback.message ?? '').length).toBeGreaterThan(0);
  });

  it('classifies claim cancellation reasons by item index', () => {
    expect(classifyClaimCancellation(['ConditionalCheckFailed', 'None'])).toBe(UNIT_ALREADY_CLAIMED);
    expect(classifyClaimCancellation(['None', 'ConditionalCheckFailed'])).toBe(INSUFFICIENT_STOCK);
    expect(classifyClaimCancellation([{ Code: 'ConditionalCheckFailed' }, { Code: 'None' }])).toBe(UNIT_ALREADY_CLAIMED);
    expect(classifyClaimCancellation([{ Code: 'None' }, { Code: 'ConditionalCheckFailed' }])).toBe(INSUFFICIENT_STOCK);
    expect(classifyClaimCancellation(['None', 'None'])).toBeNull();
    expect(classifyClaimCancellation(undefined)).toBeNull();
  });

  it('serializes results so a JSON round trip deep-equals the original', () => {
    const withJunk = okResult({ unitId: 'u1', status: undefined, expiresAt: new Date(0), nested: { keep: 1, drop: undefined, list: [1, 'two', null] } });
    const serialized = toActionResult(withJunk);
    expect(JSON.parse(JSON.stringify(serialized))).toEqual(JSON.parse(JSON.stringify(serialized)));
    const failing = toActionResult(failResult(INSUFFICIENT_STOCK));
    expect(failing.ok).toBe(false);
    expect(JSON.parse(JSON.stringify(failing))).toEqual(failing);
    expect(isActionResult(failing)).toBe(true);
    expect(isActionResult({ ok: 'yes' })).toBe(false);
    expect(isActionResult(null)).toBe(false);
    expect(isActionResult(okResult({ a: 1 }))).toBe(true);
  });
});

describe('logic/types stock field resolvers', () => {
  it('maps item type to the six stock attribute names (Postgres snake_case)', () => {
    expect(availableField('blanket')).toBe('stock_available_blanket');
    expect(availableField('jacket')).toBe('stock_available_jacket');
    expect(reservedField('blanket')).toBe('stock_reserved_blanket');
    expect(reservedField('jacket')).toBe('stock_reserved_jacket');
    expect(deliveredField('blanket')).toBe('stock_delivered_blanket');
    expect(deliveredField('jacket')).toBe('stock_delivered_jacket');
    expect(itemPlural('blanket')).toBe('blankets');
    expect(itemPlural('jacket')).toBe('jackets');
  });

  it('types a NeedUnit record with Postgres snake_case field names', () => {
    const unit: NeedUnitRecord = {
      id: 'unit-1',
      shelter_id: 'shelter-1',
      item_type: 'blanket',
      quantity: 10,
      status: 'OPEN',
      claimed_by: null,
      collection_point_id: null,
      claim_expires_at: null,
      needs_changed: false,
      alert_message: null,
      last_status_change_at: null,
    };
    expect(unit.item_type).toBe('blanket');
    expect('last_status_change_at' in unit).toBe(true);
    expect('updatedAt' in unit).toBe(false);
  });
});
