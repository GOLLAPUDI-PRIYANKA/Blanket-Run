import { availableField, reservedField, type CollectionPointRecord, type NeedUnitRecord } from './types';
import type { StructuralTransactInput, StructuralUpdate } from './plan';

const NEEDUNIT_TABLE = 'NeedUnit';
const COLLECTIONPOINT_TABLE = 'CollectionPoint';

export function isReleasableClaim(unit: NeedUnitRecord, now: number): boolean {
  if (unit.status !== 'CLAIMED') return false;
  const exp = unit.claim_expires_at;
  if (typeof exp !== 'string' || exp.trim().length === 0) return false;
  const parsed = Date.parse(exp);
  return Number.isFinite(parsed) && parsed < now;
}

export function selectReleasableClaims(units: NeedUnitRecord[], now: number): NeedUnitRecord[] {
  return units.filter(u => isReleasableClaim(u, now));
}

export function buildReleaseTransaction(
  unit: NeedUnitRecord,
  collectionPoint: CollectionPointRecord | undefined,
  now: number,
): StructuralTransactInput | null {
  const cpId = collectionPoint?.id ?? unit.collection_point_id ?? undefined;
  if (!cpId) return null;
  const res = reservedField(unit.item_type);
  const avail = availableField(unit.item_type);
  const unitUpdate: StructuralUpdate = {
    TableName: NEEDUNIT_TABLE, Key: { id: unit.id },
    ConditionExpression: '#s = :claimed',
    UpdateExpression: 'SET #s = :open, needs_changed = :nc, alert_message = :null, last_status_change_at = :now, claimed_by = :null, collection_point_id = :null, claim_expires_at = :null',
    ExpressionAttributeNames: { '#s': 'status' },
    ExpressionAttributeValues: { ':claimed': 'CLAIMED', ':open': 'OPEN', ':nc': false, ':null': null, ':now': new Date(now).toISOString() },
  };
  const stockUpdate: StructuralUpdate = {
    TableName: COLLECTIONPOINT_TABLE, Key: { id: cpId },
    UpdateExpression: 'SET #res = #res - :qty, #avail = #avail + :qty',
    ExpressionAttributeNames: { '#res': res, '#avail': avail },
    ExpressionAttributeValues: { ':qty': unit.quantity },
  };
  return { TransactItems: [{ Update: unitUpdate }, { Update: stockUpdate }] };
}
