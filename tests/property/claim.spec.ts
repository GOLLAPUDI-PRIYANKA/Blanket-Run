import { describe, expect, it } from 'vitest';
import { assert, constantFrom, nat, property as fcProperty } from 'fast-check';
import { SimulatedDynamo, type SimTables } from './helpers/simulatedDdb';
import { planClaim, planDeliver, planEdit, planPickUp, buildClaimCancellationResult } from '@logic/plan';
import { selectReleasableClaims, buildReleaseTransaction } from '@logic/sweep';
import { classifyClaimCancellation } from '@logic/errors';
import type { CollectionPointRecord, NeedUnitRecord, UnitStatus } from '@logic/types';
import type { TransportMode } from '@logic/caps';

/**
 * Property suites: stock never negative, second claim rejected, conservation.
 * Uses the shared in-memory transaction executor with Postgres snake_case field names.
 */

const UNIT_TABLE = 'NeedUnit';
const CP_TABLE = 'CollectionPoint';
type ItemKind = 'blanket' | 'jacket';

interface Scenario { itemType: ItemKind; qty: number; available: number; reserved: number; delivered: number; }

function stockKeys(itemType: ItemKind) {
  return {
    avail: `stock_available_${itemType}`,
    res: `stock_reserved_${itemType}`,
    del: `stock_delivered_${itemType}`,
  };
}

function unitRecord(db: SimulatedDynamo, id = 'unit-1'): NeedUnitRecord {
  const item = db.getItem(UNIT_TABLE, { id });
  if (!item) throw new Error('unit missing');
  return item as unknown as NeedUnitRecord;
}
function cpRecord(db: SimulatedDynamo, id = 'cp-1'): CollectionPointRecord {
  const item = db.getItem(CP_TABLE, { id });
  if (!item) throw new Error('collection point missing');
  return item as unknown as CollectionPointRecord;
}

function seededTables(scenario: Scenario, unitStatus: UnitStatus): SimTables {
  return {
    [UNIT_TABLE]: {
      'unit-1': {
        id: 'unit-1', shelter_id: 'shelter-1',
        item_type: scenario.itemType, quantity: scenario.qty, status: unitStatus,
        claimed_by: null, collection_point_id: null, claim_expires_at: null,
        needs_changed: false, alert_message: null, last_status_change_at: null,
      },
    },
    [CP_TABLE]: {
      'cp-1': {
        id: 'cp-1', name: 'Connaught Place hub', lat: 28.6315, lng: 77.2167,
        stock_available_blanket: scenario.itemType === 'blanket' ? scenario.available : 3,
        stock_available_jacket: scenario.itemType === 'jacket' ? scenario.available : 3,
        stock_reserved_blanket: scenario.itemType === 'blanket' ? scenario.reserved : 1,
        stock_reserved_jacket: scenario.itemType === 'jacket' ? scenario.reserved : 1,
        stock_delivered_blanket: scenario.itemType === 'blanket' ? scenario.delivered : 2,
        stock_delivered_jacket: scenario.itemType === 'jacket' ? scenario.delivered : 2,
      },
    },
  };
}

function claimPlanFor(db: SimulatedDynamo, volunteer: string, mode: TransportMode, activeClaims: number, now: number) {
  return planClaim({
    unit: unitRecord(db), collectionPoint: cpRecord(db),
    volunteerId: volunteer, volunteerDisplayName: volunteer === 'vol-A' ? 'Priya' : 'Arjun',
    transportMode: mode, activeClaims, now,
  });
}

function applyClaim(db: SimulatedDynamo, volunteer: string, mode: TransportMode, activeClaims = 0): 'applied' | 'rejected' {
  const plan = claimPlanFor(db, volunteer, mode, activeClaims, 1_000);
  if (plan.kind === 'error') return 'rejected';
  if (plan.kind !== 'transact') return 'rejected';
  db.transactWrite(plan.input);
  return 'applied';
}

describe('claim planner properties', () => {
  it('property: claim applies atomically or leaves both records untouched; stock never goes negative', () => {
    assert(
      fcProperty(
        constantFrom<ItemKind>('blanket', 'jacket'),
        nat(20).map(n => n + 1),
        nat(60),
        constantFrom<UnitStatus>('OPEN', 'CLAIMED', 'PICKED_UP', 'DELIVERED', 'CANCELLED'),
        (itemType, quantity, available, unitStatus) => {
          const scenario: Scenario = { itemType, qty: quantity, available, reserved: 2, delivered: 3 };
          const db = new SimulatedDynamo(seededTables(scenario, unitStatus));
          const keys = stockKeys(itemType);
          const plan = claimPlanFor(db, 'vol-A', 'bike', 0, 1_000);

          if (unitStatus !== 'OPEN') {
            expect(plan.kind).toBe('transact');
            let threw = false;
            try { db.transactWrite((plan as { kind: 'transact'; input: never }).input); } catch { threw = true; }
            expect(threw).toBe(true);
            expect(db.getItem(CP_TABLE, { id: 'cp-1' })?.[keys.avail]).toBe(available);
            expect(db.getItem(UNIT_TABLE, { id: 'unit-1' })?.status).toBe(unitStatus);
            return true;
          }

          expect(plan.kind).toBe('transact');
          let threw = false;
          try { db.transactWrite((plan as { kind: 'transact'; input: never }).input); } catch { threw = true; }

          if (available < quantity) {
            expect(threw).toBe(true);
            expect(db.getItem(CP_TABLE, { id: 'cp-1' })?.[keys.avail]).toBe(available);
            expect(db.getItem(UNIT_TABLE, { id: 'unit-1' })?.status).toBe('OPEN');
          } else {
            expect(threw).toBe(false);
            const cp = db.getItem(CP_TABLE, { id: 'cp-1' });
            const unit = db.getItem(UNIT_TABLE, { id: 'unit-1' });
            expect(cp?.[keys.avail]).toBe(available - quantity);
            expect(cp?.[keys.res]).toBe(scenario.reserved + quantity);
            expect((cp?.[keys.avail] as number) >= 0).toBe(true);
            expect(unit?.status).toBe('CLAIMED');
          }
          return true;
        },
      ),
      { numRuns: 100 },
    );
  });

  it('property: a second claim on the same unit is rejected with UNIT_ALREADY_CLAIMED', () => {
    assert(
      fcProperty(
        constantFrom<ItemKind>('blanket', 'jacket'),
        nat(20).map(n => n + 1),
        nat(40),
        constantFrom<TransportMode>('foot', 'bike', 'car'),
        (itemType, quantity, availableBoost) => {
          const available = quantity + availableBoost;
          const db = new SimulatedDynamo(seededTables({ itemType, qty: quantity, available, reserved: 0, delivered: 0 }, 'OPEN'));
          const keys = stockKeys(itemType);
          expect(applyClaim(db, 'vol-A', 'bike')).toBe('applied');
          let canceled: unknown = null;
          try { applyClaim(db, 'vol-B', 'bike'); } catch (error) { canceled = error; }
          expect(canceled).toBeTruthy();
          const reasons = (canceled as { cancellationReasons?: string[] }).cancellationReasons;
          const code = classifyClaimCancellation(reasons ?? []);
          expect(code).toBe('UNIT_ALREADY_CLAIMED');
          expect(buildClaimCancellationResult(reasons ?? []).errorCode).toBe('UNIT_ALREADY_CLAIMED');
          const cp = db.getItem(CP_TABLE, { id: 'cp-1' });
          expect(cp?.[keys.avail]).toBe(available - quantity);
          expect(cp?.[keys.res]).toBe(quantity);
          expect(db.getItem(UNIT_TABLE, { id: 'unit-1' })?.claimed_by).toBe('vol-A');
          return true;
        },
      ),
      { numRuns: 100 },
    );
  });

  it('property: available + reserved + delivered is conserved across any sequence of actions', () => {
    assert(
      fcProperty(
        constantFrom<ItemKind>('blanket', 'jacket'),
        nat(60),
        nat(12),
        (itemType, availableStart, _lengthSeed) => {
          const quantity = itemType === 'blanket' ? 10 : 5;
          const db = new SimulatedDynamo(seededTables({ itemType, qty: quantity, available: availableStart, reserved: 0, delivered: 0 }, 'OPEN'));
          const keys = stockKeys(itemType);
          const total = () => {
            const cp = db.getItem(CP_TABLE, { id: 'cp-1' });
            return (cp?.[keys.avail] as number) + (cp?.[keys.res] as number) + (cp?.[keys.del] as number);
          };
          const initialTotal = total();
          const ops = ['claim', 'claimB', 'pickup', 'deliver', 'editCancel', 'expire'];
          for (let step = 0; step <= _lengthSeed; step++) {
            const op = ops[step % ops.length];
            const unit = unitRecord(db);
            const cp = cpRecord(db);
            if (op === 'claim' || op === 'claimB') {
              const plan = planClaim({ unit, collectionPoint: cp, volunteerId: op === 'claim' ? 'vol-A' : 'vol-B', volunteerDisplayName: 'x', transportMode: 'car', activeClaims: 0, now: 1_000 });
              if (plan.kind === 'transact') { try { db.transactWrite(plan.input); } catch {} }
            } else if (op === 'pickup') {
              const plan = planPickUp({ unit, now: 1_000 });
              if (plan.kind === 'update') { try { db.update(plan.input); } catch {} }
            } else if (op === 'deliver') {
              const plan = planDeliver({ unit, collectionPoint: cp, now: 1_000 });
              if (plan.kind === 'transact') { try { db.transactWrite(plan.input); } catch {} }
            } else if (op === 'editCancel') {
              const plan = planEdit({ unit, reason: 'reduced', now: 1_000 });
              if (plan.kind === 'update') { try { db.update(plan.input); } catch {} }
              else if (plan.kind === 'transact') { try { db.transactWrite(plan.input); } catch {} }
            } else {
              const allUnits = Object.values((db.snapshot()[UNIT_TABLE] ?? {}) as Record<string, unknown>).map(e => e as unknown as NeedUnitRecord);
              for (const releasable of selectReleasableClaims(allUnits, 2_000)) {
                const input = buildReleaseTransaction(releasable, undefined, 2_000);
                if (input) { try { db.transactWrite(input); } catch {} }
              }
            }
            const cpNow = db.getItem(CP_TABLE, { id: 'cp-1' });
            expect(cpNow?.[keys.avail] as number).toBeGreaterThanOrEqual(0);
            expect(cpNow?.[keys.res] as number).toBeGreaterThanOrEqual(0);
            expect(cpNow?.[keys.del] as number).toBeGreaterThanOrEqual(0);
            expect(total()).toBe(initialTotal);
          }
          return true;
        },
      ),
      { numRuns: 100 },
    );
  });

  it('property: transport caps reject claims at the cap for every mode', () => {
    assert(
      fcProperty(
        constantFrom<TransportMode>('foot', 'bike', 'car'),
        nat(60),
        (mode, activeClaims) => {
          const caps: Record<TransportMode, number> = { foot: 5, bike: 15, car: 50 };
          const db = new SimulatedDynamo(seededTables({ itemType: 'blanket', qty: 10, available: 50, reserved: 0, delivered: 0 }, 'OPEN'));
          const plan = claimPlanFor(db, 'vol-A', mode, activeClaims, 1_000);
          if (activeClaims >= caps[mode]) {
            expect(plan.kind).toBe('error');
            expect((plan as { result: { errorCode: string } }).result.errorCode).toBe('TRANSPORT_CAP_EXCEEDED');
          } else {
            expect(plan.kind).not.toBe('error');
          }
          return true;
        },
      ),
      { numRuns: 100 },
    );
  });
});
