import { describe, expect, it } from 'vitest';
import { assert, constantFrom, nat, property as fcProperty } from 'fast-check';
import {
  SimulatedConditionalCheckFailedError,
  SimulatedDynamo,
  SimulatedTransactionCanceledError,
  type SimTables,
  type TransactWriteInputLike,
  type UpdateWriteLike,
} from './helpers/simulatedDdb';

/**
 * Smoke spec for the shared property-test harness (Stage 0, task 1.3).
 *
 * Stage 2 suites import the same simulated executor to exercise the pure
 * planners; these assertions pin down the executor's core contract first:
 * transaction all-or-nothing application, per-item condition-failure
 * attribution, single-update condition enforcement, and the attribute
 * clearing semantics the claim/edit/sweep planners rely on.
 */

// Transport-mode cap fixture shared with the Stage 2 caps module
// (@logic/caps TRANSPORT_CAPS: foot 5, bike 15, car 50). Duplicated here so
// the harness smoke test does not depend on backend files that land in Stage 2.
const TRANSPORT_CAPS = { foot: 5, bike: 15, car: 50 } as const;
type TransportMode = keyof typeof TRANSPORT_CAPS;

const UNIT_TABLE = 'NeedUnit';
const CP_TABLE = 'CollectionPoint';

function seededTables(): SimTables {
  return {
    [UNIT_TABLE]: {
      'unit-1': {
        id: 'unit-1',
        shelterId: 'shelter-1',
        itemType: 'blanket',
        quantity: 10,
        status: 'OPEN',
        claimedByVolunteerId: null,
        volunteerDisplayName: null,
        collectionPointId: null,
        claimExpiresAt: null,
        needsChanged: false,
        alertMessage: null,
      },
    },
    [CP_TABLE]: {
      'cp-1': {
        id: 'cp-1',
        name: 'Connaught Place hub',
        stockAvailableBlankets: 20,
        stockReservedBlankets: 0,
        stockDeliveredBlankets: 0,
      },
    },
  };
}

/** The exact two-item claim transaction shape planClaim emits (Stage 2). */
function claimTransaction(now: number, volunteerId = 'vol-1'): TransactWriteInputLike {
  const unitUpdate: UpdateWriteLike = {
    TableName: UNIT_TABLE,
    Key: { id: 'unit-1' },
    ConditionExpression: '#s = :open',
    UpdateExpression:
      'SET #s = :claimed, claimedByVolunteerId = :vol, volunteerDisplayName = :dn, ' +
      'collectionPointId = :cp, claimExpiresAt = :exp, needsChanged = :nc, alertMessage = :null, lastStatusChangeAt = :now',
    ExpressionAttributeNames: { '#s': 'status' },
    ExpressionAttributeValues: {
      ':open': 'OPEN',
      ':claimed': 'CLAIMED',
      ':vol': volunteerId,
      ':dn': 'Priya',
      ':cp': 'cp-1',
      ':exp': new Date(now + 30 * 60 * 1000).toISOString(),
      ':nc': false,
      ':null': null,
      ':now': new Date(now).toISOString(),
    },
  };
  const stockUpdate: UpdateWriteLike = {
    TableName: CP_TABLE,
    Key: { id: 'cp-1' },
    ConditionExpression: '#avail >= :qty',
    UpdateExpression: 'SET #avail = #avail - :qty, #res = #res + :qty',
    ExpressionAttributeNames: { '#avail': 'stockAvailableBlankets', '#res': 'stockReservedBlankets' },
    ExpressionAttributeValues: { ':qty': 10 },
  };
  return { TransactItems: [{ Update: unitUpdate }, { Update: stockUpdate }] };
}

describe('in-memory transaction executor harness', () => {
  it('applies every item of a transaction when all conditions pass', () => {
    const db = new SimulatedDynamo(seededTables());
    const before = db.snapshot();

    db.transactWrite(claimTransaction(1_000));

    const unit = db.getItem(UNIT_TABLE, { id: 'unit-1' });
    const cp = db.getItem(CP_TABLE, { id: 'cp-1' });
    expect(unit?.status).toBe('CLAIMED');
    expect(unit?.claimedByVolunteerId).toBe('vol-1');
    expect(unit?.collectionPointId).toBe('cp-1');
    expect(unit?.claimExpiresAt).toBe(new Date(1_000 + 30 * 60 * 1000).toISOString());
    expect(unit?.needsChanged).toBe(false);
    expect(unit?.lastStatusChangeAt).toBe(new Date(1_000).toISOString());
    expect('alertMessage' in (unit ?? {})).toBe(false); // null assignment clears
    expect(cp?.stockAvailableBlankets).toBe(10); // 20 - 10
    expect(cp?.stockReservedBlankets).toBe(10); // 0 + 10
    expect(cp?.stockDeliveredBlankets).toBe(0);
    // untouched fields survive the transaction
    expect(unit?.quantity).toBe(10);
    expect(cp?.name).toBe('Connaught Place hub');
    expect(before[UNIT_TABLE]['unit-1'].status).toBe('OPEN');
  });

  it('rejects the whole transaction and leaves both records unchanged when the unit condition fails', () => {
    const tables = seededTables();
    tables[UNIT_TABLE]['unit-1'].status = 'CLAIMED';
    const db = new SimulatedDynamo(tables);

    let caught: unknown;
    try {
      db.transactWrite(claimTransaction(1_000));
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(SimulatedTransactionCanceledError);
    const canceled = caught as SimulatedTransactionCanceledError;
    expect(canceled.itemIndex).toBe(0);
    expect(canceled.cancellationReasons).toEqual([
      'ConditionalCheckFailed',
      'None',
    ]);
    expect(db.getItem(UNIT_TABLE, { id: 'unit-1' })?.status).toBe('CLAIMED');
    expect(db.getItem(CP_TABLE, { id: 'cp-1' })?.stockAvailableBlankets).toBe(20);
    expect(db.getItem(CP_TABLE, { id: 'cp-1' })?.stockReservedBlankets).toBe(0);
  });

  it('rejects the whole transaction, attributing the stock item index, when available stock is insufficient', () => {
    const tables = seededTables();
    tables[CP_TABLE]['cp-1'].stockAvailableBlankets = 5; // below quantity 10
    const db = new SimulatedDynamo(tables);

    let caught: unknown;
    try {
      db.transactWrite(claimTransaction(1_000));
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(SimulatedTransactionCanceledError);
    const canceled = caught as SimulatedTransactionCanceledError;
    expect(canceled.itemIndex).toBe(1);
    expect(canceled.cancellationReasons).toEqual([
      'None',
      'ConditionalCheckFailed',
    ]);
    expect(db.getItem(UNIT_TABLE, { id: 'unit-1' })?.status).toBe('OPEN');
    expect(db.getItem(UNIT_TABLE, { id: 'unit-1' })?.claimedByVolunteerId).toBeNull();
    expect(db.getItem(CP_TABLE, { id: 'cp-1' })?.stockAvailableBlankets).toBe(5);
    expect(db.getItem(CP_TABLE, { id: 'cp-1' })?.stockReservedBlankets).toBe(0);
  });

  it('runs a single conditional update (pickup shape) and enforces its condition', () => {
    const tables = seededTables();
    tables[UNIT_TABLE]['unit-1'].status = 'CLAIMED';
    const db = new SimulatedDynamo(tables);

    const pickup: UpdateWriteLike = {
      TableName: UNIT_TABLE,
      Key: { id: 'unit-1' },
      ConditionExpression: '#s = :claimed',
      UpdateExpression: 'SET #s = :pickedUp',
      ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: { ':claimed': 'CLAIMED', ':pickedUp': 'PICKED_UP' },
    };
    db.update(pickup);
    expect(db.getItem(UNIT_TABLE, { id: 'unit-1' })?.status).toBe('PICKED_UP');

    // Same condition now fails: prior status is PICKED_UP, not CLAIMED.
    expect(() => db.update(pickup)).toThrow(SimulatedConditionalCheckFailedError);
    expect(db.getItem(UNIT_TABLE, { id: 'unit-1' })?.status).toBe('PICKED_UP');
  });

  it('clears attributes via REMOVE and treats numeric arithmetic on missing attributes as starting at zero', () => {
    const db = new SimulatedDynamo(seededTables());

    db.update({
      TableName: CP_TABLE,
      Key: { id: 'cp-1' },
      UpdateExpression: 'SET stockDeliveredJackets = stockDeliveredJackets + :q',
      ExpressionAttributeValues: { ':q': 7 },
    });
    expect(db.getItem(CP_TABLE, { id: 'cp-1' })?.stockDeliveredJackets).toBe(7);

    db.update({
      TableName: UNIT_TABLE,
      Key: { id: 'unit-1' },
      UpdateExpression: 'SET needsChanged = :nc REMOVE claimExpiresAt',
      ExpressionAttributeValues: { ':nc': true },
    });
    const unit = db.getItem(UNIT_TABLE, { id: 'unit-1' });
    expect(unit?.needsChanged).toBe(true);
    expect('claimExpiresAt' in (unit ?? {})).toBe(false);
  });

  it('property: transport caps are the fixture values foot < bike < car for every mode', () => {
    // Tiny constant-property example proving the fast-check wiring works;
    // the authoritative property against @logic/caps lands with Stage 2.
    const modes: TransportMode[] = ['foot', 'bike', 'car'];
    const expected: Record<TransportMode, number> = { foot: 5, bike: 15, car: 50 };
    assert(
      fcProperty(
        constantFrom(...modes),
        nat(200),
        (mode, activeClaims) => {
          const cap = TRANSPORT_CAPS[mode];
          expect(cap).toBe(expected[mode]);
          expect(cap).toBeGreaterThan(0);
          // Ordering foot < bike < car holds for every sampled mode.
          expect(TRANSPORT_CAPS.foot).toBeLessThan(TRANSPORT_CAPS.bike);
          expect(TRANSPORT_CAPS.bike).toBeLessThan(TRANSPORT_CAPS.car);
          // The active-claim pre-check rule both the screen and the RPC function apply:
          // a claim must be blocked exactly when activeClaims >= cap.
          const blocked = activeClaims >= cap;
          expect(blocked).toBe(activeClaims >= expected[mode]);
        },
      ),
      { numRuns: 100 },
    );
  });
});
