import { CLAIM_TTL_MS, TRANSPORT_CAPS, isTransportCapExceeded, type TransportMode } from './caps';
import {
  classifyClaimCancellation, failResult, INTERNAL, INVALID_TRANSITION,
  TRANSPORT_CAP_EXCEEDED, UNIT_NOT_FOUND, type ActionResult,
} from './errors';
import { availableField, deliveredField, itemPlural, reservedField, type CollectionPointRecord, type NeedUnitRecord } from './types';

export interface StructuralUpdate {
  TableName: string;
  Key: Record<string, unknown>;
  ConditionExpression?: string;
  UpdateExpression?: string;
  ExpressionAttributeNames?: Record<string, string>;
  ExpressionAttributeValues?: Record<string, unknown>;
}
export interface StructuralTransactInput { TransactItems: { Update: StructuralUpdate }[]; }
export type Plan =
  | { kind: 'transact'; input: StructuralTransactInput }
  | { kind: 'update'; input: StructuralUpdate }
  | { kind: 'error'; result: ActionResult };

const NEEDUNIT_TABLE = 'NeedUnit';
const COLLECTIONPOINT_TABLE = 'CollectionPoint';
function iso(now: number) { return new Date(now).toISOString(); }

export interface ClaimPlannerInput {
  unit?: NeedUnitRecord | null;
  collectionPoint?: CollectionPointRecord | null;
  volunteerId: string;
  volunteerDisplayName: string;
  transportMode: TransportMode;
  activeClaims: number;
  now: number;
}

export function planClaim(input: ClaimPlannerInput): Plan {
  const { unit, collectionPoint, transportMode, activeClaims, now } = input;
  if (!unit) return { kind: 'error', result: failResult(UNIT_NOT_FOUND) };
  if (!collectionPoint) return { kind: 'error', result: failResult(UNIT_NOT_FOUND, 'Collection point not found.') };
  if (isTransportCapExceeded(transportMode, activeClaims)) {
    const cap = TRANSPORT_CAPS[transportMode];
    return { kind: 'error', result: failResult(TRANSPORT_CAP_EXCEEDED, `Transport cap reached: ${transportMode} allows at most ${cap} active claims.`) };
  }
  const avail = availableField(unit.item_type);
  const res = reservedField(unit.item_type);
  return {
    kind: 'transact',
    input: {
      TransactItems: [
        {
          Update: {
            TableName: NEEDUNIT_TABLE, Key: { id: unit.id },
            ConditionExpression: '#s = :open',
            UpdateExpression: 'SET #s = :claimed, claimed_by = :vol, collection_point_id = :cp, claim_expires_at = :exp, needs_changed = :nc, alert_message = :null, last_status_change_at = :now',
            ExpressionAttributeNames: { '#s': 'status' },
            ExpressionAttributeValues: { ':open': 'OPEN', ':claimed': 'CLAIMED', ':vol': input.volunteerId, ':cp': collectionPoint.id, ':exp': iso(now + CLAIM_TTL_MS), ':nc': false, ':null': null, ':now': iso(now) },
          },
        },
        {
          Update: {
            TableName: COLLECTIONPOINT_TABLE, Key: { id: collectionPoint.id },
            ConditionExpression: '#avail >= :qty',
            UpdateExpression: 'SET #avail = #avail - :qty, #res = #res + :qty',
            ExpressionAttributeNames: { '#avail': avail, '#res': res },
            ExpressionAttributeValues: { ':qty': unit.quantity },
          },
        },
      ],
    },
  };
}

export function planPickUp(input: { unit?: NeedUnitRecord | null; now: number }): Plan {
  const { unit, now } = input;
  if (!unit) return { kind: 'error', result: failResult(UNIT_NOT_FOUND) };
  if (unit.status !== 'CLAIMED') return { kind: 'error', result: failResult(INVALID_TRANSITION, `Cannot pick up: status is ${unit.status}.`) };
  return {
    kind: 'update',
    input: {
      TableName: NEEDUNIT_TABLE, Key: { id: unit.id },
      ConditionExpression: '#s = :claimed',
      UpdateExpression: 'SET #s = :pickedUp, last_status_change_at = :now',
      ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: { ':claimed': 'CLAIMED', ':pickedUp': 'PICKED_UP', ':now': iso(now) },
    },
  };
}

export function planDeliver(input: { unit?: NeedUnitRecord | null; collectionPoint?: CollectionPointRecord | null; now: number }): Plan {
  const { unit, collectionPoint, now } = input;
  if (!unit) return { kind: 'error', result: failResult(UNIT_NOT_FOUND) };
  if (!collectionPoint) return { kind: 'error', result: failResult(UNIT_NOT_FOUND, 'Collection point not found.') };
  if (unit.status !== 'PICKED_UP') return { kind: 'error', result: failResult(INVALID_TRANSITION, `Cannot deliver: status is ${unit.status}.`) };
  const res = reservedField(unit.item_type);
  const del = deliveredField(unit.item_type);
  return {
    kind: 'transact',
    input: {
      TransactItems: [
        {
          Update: {
            TableName: NEEDUNIT_TABLE, Key: { id: unit.id },
            ConditionExpression: '#s = :pickedUp',
            UpdateExpression: 'SET #s = :delivered, claim_expires_at = :null, last_status_change_at = :now',
            ExpressionAttributeNames: { '#s': 'status' },
            ExpressionAttributeValues: { ':pickedUp': 'PICKED_UP', ':delivered': 'DELIVERED', ':null': null, ':now': iso(now) },
          },
        },
        {
          Update: {
            TableName: COLLECTIONPOINT_TABLE, Key: { id: collectionPoint.id },
            UpdateExpression: 'SET #res = #res - :qty, #del = :del + :qty',
            ExpressionAttributeNames: { '#res': res, '#del': del },
            ExpressionAttributeValues: { ':qty': unit.quantity },
          },
        },
      ],
    },
  };
}

export function buildAlert(reason: string | undefined, unit: NeedUnitRecord): string {
  const why = (reason ?? '').trim();
  return `Shelter changed its need${why ? ` — ${why}` : ''}: the ${unit.quantity} ${itemPlural(unit.item_type)} unit is no longer required.`;
}

export function planEdit(input: { unit?: NeedUnitRecord | null; reason?: string | null; now: number }): Plan {
  const { unit, reason, now } = input;
  if (!unit) return { kind: 'error', result: failResult(UNIT_NOT_FOUND) };
  if (unit.status === 'CLAIMED') {
    const res = reservedField(unit.item_type);
    const avail = availableField(unit.item_type);
    const cpId = unit.collection_point_id ?? undefined;
    const unitUpdate: StructuralUpdate = {
      TableName: NEEDUNIT_TABLE, Key: { id: unit.id },
      ConditionExpression: '#s = :claimed',
      UpdateExpression: 'SET #s = :open, needs_changed = :nc, alert_message = :msg, claimed_by = :null, collection_point_id = :null, claim_expires_at = :null, last_status_change_at = :now',
      ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: { ':claimed': 'CLAIMED', ':open': 'OPEN', ':nc': false, ':msg': buildAlert(reason ?? undefined, unit), ':null': null, ':now': iso(now) },
    };
    if (!cpId) return { kind: 'update', input: unitUpdate };
    return {
      kind: 'transact',
      input: {
        TransactItems: [
          { Update: unitUpdate },
          {
            Update: {
              TableName: COLLECTIONPOINT_TABLE, Key: { id: cpId },
              UpdateExpression: 'SET #res = #res - :qty, #avail = #avail + :qty',
              ExpressionAttributeNames: { '#res': res, '#avail': avail },
              ExpressionAttributeValues: { ':qty': unit.quantity },
            },
          },
        ],
      },
    };
  }
  if (unit.status === 'PICKED_UP') {
    return {
      kind: 'update',
      input: {
        TableName: NEEDUNIT_TABLE, Key: { id: unit.id },
        ConditionExpression: '#s = :pickedUp',
        UpdateExpression: 'SET needs_changed = :nc, alert_message = :msg, last_status_change_at = :now',
        ExpressionAttributeNames: { '#s': 'status' },
        ExpressionAttributeValues: { ':pickedUp': 'PICKED_UP', ':nc': true, ':msg': buildAlert(reason ?? undefined, unit), ':now': iso(now) },
      },
    };
  }
  if (unit.status === 'OPEN') {
    return {
      kind: 'update',
      input: {
        TableName: NEEDUNIT_TABLE, Key: { id: unit.id },
        ConditionExpression: '#s = :open',
        UpdateExpression: 'SET #s = :cancelled, last_status_change_at = :now',
        ExpressionAttributeNames: { '#s': 'status' },
        ExpressionAttributeValues: { ':open': 'OPEN', ':cancelled': 'CANCELLED', ':now': iso(now) },
      },
    };
  }
  return {
    kind: 'update',
    input: {
      TableName: NEEDUNIT_TABLE, Key: { id: unit.id },
      ConditionExpression: '#s = :final',
      UpdateExpression: 'SET last_status_change_at = :now',
      ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: { ':final': unit.status, ':now': iso(now) },
    },
  };
}

export function buildClaimCancellationResult(cancellationReasons: unknown[] | undefined | null): ActionResult {
  const code = classifyClaimCancellation(cancellationReasons ?? []);
  if (code === null) return failResult(INTERNAL, 'The claim could not be completed. Please try again.');
  return failResult(code);
}
