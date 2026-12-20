/**
 * Pure in-memory transaction executor for the property test suites.
 *
 * Purpose: property suites execute the pure planner outputs
 * (TransactWriteItems / conditional UpdateItem command shapes) against this
 * module instead of a real database client, so properties such as atomic claim
 * failure, raced-claim exactly-one-winner, and edit/expiry stock round trips
 * can be verified without any external dependency.
 *
 * The commands are typed structurally (loose records), so real planner param
 * objects can be passed here without importing any SDK types.
 *
 * ---------------------------------------------------------------------------
 * SUPPORTED EXPRESSION SUBSET (documented contract for the planners):
 *
 * Tables: seeded as `Record<tableName, Record<id, item>>`. Table maps are
 * keyed by the item's single-attribute primary key (the planners only ever
 * key by `id`); a command's `Key` object is normalized via its first value.
 *
 * ConditionExpression:
 *   - One or more simple clauses joined by the literal ` AND ` (case-sensitive).
 *   - Clause forms:
 *       #name = :val | #name <> :val | #name >= :val | #name <= :val
 *       #name > :val      | #name < :val
 *       attribute_exists(#name) | attribute_not_exists(#name)
 *     where `#name` resolves through ExpressionAttributeNames (bare attribute
 *     names without a placeholder are also accepted) and `:val` through
 *     ExpressionAttributeValues.
 *   - `=` / `<>` compare with JS strict equality; a `null` expected value
 *     matches an absent attribute (the planners' clearing semantics).
 *   - Ordering operators require a numeric actual value, else the clause fails.
 *   - A missing item behaves like an item with no attributes: equality and
 *     ordering clauses fail, attribute_not_exists succeeds.
 *   - An absent ConditionExpression always passes.
 *
 * UpdateExpression:
 *   - Optional `SET <clauses>` section followed by an optional `REMOVE <paths>`
 *     section (comma-separated clauses/paths). Sections may appear in either
 *     order but each keyword at most once.
 *   - SET clause forms (LHS is `#name` or a bare attribute name):
 *       attr = :val            assign value; assigning null DELETES the
 *                              attribute (the planners' alertMessage clearing)
 *       attr = #other          copy the current value of another attribute
 *       attr = attr - :val     numeric subtract (missing attr treated as 0)
 *       attr = attr + :val     numeric add (missing attr treated as 0)
 *       attr = #n - :val       arithmetic against a names-resolved attribute
 *   - REMOVE deletes each listed attribute path.
 *   - Updating a key that does not yet exist creates the item seeded from its
 *     `Key` attributes (matching UpdateItem upsert semantics) — only when the
 *     condition (if any) passes.
 *
 * TransactWriteItems:
 *   - Only `Update` transact items are supported (the planners emit nothing
 *     else). All condition expressions are evaluated first against the
 *     pre-transaction state; if every clause passes, every update is applied
 *     and the result is committed. If any item's condition fails, NOTHING is
 *     applied and a SimulatedTransactionCanceledError is thrown carrying the
 *     failing item's index plus per-item cancellation reasons — mirroring a
 *     TransactionCanceledException whose reasons reveal which item failed.
 *
 * This module performs no I/O and mutates only its own cloned state.
 */

/** A single stored item: an arbitrary JSON-ish record. */
export type SimItem = Record<string, unknown>;

/** tableName -> (record key, derived from the item's `id`) -> item. */
export type SimTables = Record<string, Record<string, SimItem>>;

/** Structural stand-in for a conditional Update command input. */
export interface UpdateWriteLike {
  TableName: string;
  Key: Record<string, unknown>;
  ConditionExpression?: string;
  UpdateExpression?: string;
  ExpressionAttributeNames?: Record<string, string>;
  ExpressionAttributeValues?: Record<string, unknown>;
}

/** Structural stand-in for one entry of TransactWriteItems' TransactItems. */
export interface TransactWriteItemLike {
  Update?: UpdateWriteLike;
  Put?: unknown;
  Delete?: unknown;
  ConditionCheck?: unknown;
}

/** Structural stand-in for a TransactWriteItems command input. */
export interface TransactWriteInputLike {
  TransactItems: TransactWriteItemLike[];
}

/** Mirrors ConditionalCheckFailedException for single UpdateItem writes. */
export class SimulatedConditionalCheckFailedError extends Error {
  readonly reason = 'ConditionalCheckFailed' as const;

  constructor(message = 'The conditional request failed (simulated)') {
    super(message);
    this.name = 'SimulatedConditionalCheckFailedError';
  }
}

/**
 * Mirrors a transaction cancellation error: surfaces which item's condition
 * failed (itemIndex) and every item's cancellation reason, so the
 * error-taxonomy classifier can map item 0 -> UNIT_ALREADY_CLAIMED and
 * item 1 -> INSUFFICIENT_STOCK.
 */
export class SimulatedTransactionCanceledError extends Error {
  readonly reason = 'TransactionCanceledException' as const;

  constructor(
    readonly itemIndex: number,
    readonly cancellationReasons: string[],
    message?: string,
  ) {
    super(
      message ??
        `Transaction canceled (simulated): item ${itemIndex} failed its condition`,
    );
    this.name = 'SimulatedTransactionCanceledError';
  }
}

const CANCELLATION_NONE = 'None';
const CANCELLATION_CONDITIONAL_CHECK_FAILED = 'ConditionalCheckFailed';

function cloneTables(tables: SimTables): SimTables {
  return structuredClone(tables);
}

function keyOf(key: Record<string, unknown>): string {
  const firstValue = Object.values(key)[0];
  if (firstValue === undefined) {
    throw new Error('simulatedDdb: command Key must carry the item id');
  }
  return String(firstValue);
}

function resolveName(
  token: string,
  names: Record<string, string> | undefined,
): string {
  const trimmed = token.trim();
  if (trimmed.startsWith('#')) {
    const real = names?.[trimmed];
    if (real === undefined) {
      throw new Error(
        `simulatedDdb: unmapped ExpressionAttributeName placeholder ${trimmed}`,
      );
    }
    return real;
  }
  return trimmed;
}

function resolveValue(
  token: string,
  values: Record<string, unknown> | undefined,
): unknown {
  const trimmed = token.trim();
  if (!trimmed.startsWith(':')) {
    throw new Error(
      `simulatedDdb: expected a :value placeholder, received "${trimmed}"`,
    );
  }
  if (values === undefined || !(trimmed in values)) {
    throw new Error(
      `simulatedDdb: missing ExpressionAttributeValue for placeholder ${trimmed}`,
    );
  }
  return values[trimmed];
}

function asNumber(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) {
    throw new Error(
      `simulatedDdb: expected a numeric value, received ${String(value)}`,
    );
  }
  return n;
}

type ComparisonOperator = '=' | '<>' | '>=' | '<=' | '>' | '<';

function compare(
  actual: unknown,
  operator: ComparisonOperator,
  expected: unknown,
): boolean {
  switch (operator) {
    case '=':
      // null expected value matches an absent attribute (clearing semantics).
      if (expected === null) return actual === undefined || actual === null;
      return actual !== undefined && actual === expected;
    case '<>':
      if (expected === null) return actual !== undefined && actual !== null;
      return actual !== expected;
    case '>=':
      return actual !== undefined && asNumber(actual) >= asNumber(expected);
    case '<=':
      return actual !== undefined && asNumber(actual) <= asNumber(expected);
    case '>':
      return actual !== undefined && asNumber(actual) > asNumber(expected);
    case '<':
      return actual !== undefined && asNumber(actual) < asNumber(expected);
  }
}

/**
 * Evaluate a ConditionExpression in the supported subset against an item
 * (possibly absent, which behaves as an attribute-less item).
 */
export function evaluateCondition(
  item: SimItem | undefined,
  expression: string | undefined,
  names: Record<string, string> | undefined,
  values: Record<string, unknown> | undefined,
): boolean {
  if (expression === undefined || expression.trim() === '') return true;

  const clauses = expression
    .split(/\s+AND\s+/)
    .map((clause) => clause.trim())
    .filter((clause) => clause.length > 0);

  for (const clause of clauses) {
    let match = clause.match(/^attribute_not_exists\(\s*(#?\w+)\s*\)$/);
    if (match) {
      const attr = resolveName(match[1], names);
      if (item !== undefined && attr in item) return false;
      continue;
    }
    match = clause.match(/^attribute_exists\(\s*(#?\w+)\s*\)$/);
    if (match) {
      const attr = resolveName(match[1], names);
      if (item === undefined || !(attr in item)) return false;
      continue;
    }
    match = clause.match(/^(#?\w+)\s*(=|<>|>=|<=|>|<)\s*(:\w+)$/);
    if (match === null) {
      throw new Error(
        `simulatedDdb: unsupported ConditionExpression clause "${clause}"`,
      );
    }
    const attr = resolveName(match[1], names);
    const actual = item === undefined ? undefined : item[attr];
    if (!compare(actual, match[2] as ComparisonOperator, resolveValue(match[3], values))) {
      return false;
    }
  }
  return true;
}

/**
 * Apply an UpdateExpression in the supported subset to an item, in place.
 * The caller is responsible for having already verified any condition.
 */
export function applyUpdate(
  item: SimItem,
  expression: string,
  names: Record<string, string> | undefined,
  values: Record<string, unknown> | undefined,
): void {
  const setSection: string[] = [];
  const removePaths: string[] = [];

  // Split on the REMOVE keyword (at most one REMOVE section is supported).
  const removeSplit = expression.split(/\bREMOVE\b/);
  if (removeSplit.length > 2) {
    throw new Error(
      'simulatedDdb: at most one REMOVE section is supported per UpdateExpression',
    );
  }
  const [setPartRaw, removePartRaw] = removeSplit;
  const setPart = setPartRaw.replace(/\bSET\b/, '').trim();
  if (removeSplit.length === 2 && setPart.length > 0 && removePartRaw === undefined) {
    throw new Error('simulatedDdb: unreachable REMOVE split');
  }
  const removePart = (removePartRaw ?? '').trim();

  if (setPart.length > 0) {
    for (const clause of setPart.split(',').map((c) => c.trim()).filter(Boolean)) {
      const eq = clause.match(/^(#?\w+)\s*=\s*(.+)$/);
      if (eq === null) {
        throw new Error(`simulatedDdb: unsupported SET clause "${clause}"`);
      }
      const attr = resolveName(eq[1], names);
      const rhs = eq[2].trim();

      const arithmetic = rhs.match(/^(#?\w+)\s*([+-])\s*(:\w+)$/);
      if (arithmetic !== null) {
        const sourceAttr = resolveName(arithmetic[1], names);
        const base = asNumber(item[sourceAttr] ?? 0);
        const delta = asNumber(resolveValue(arithmetic[3], values));
        item[attr] = arithmetic[2] === '+' ? base + delta : base - delta;
        continue;
      }
      if (rhs.startsWith(':')) {
        const value = resolveValue(rhs, values);
        if (value === null) {
          delete item[attr]; // assigning null clears the attribute
        } else {
          item[attr] = value;
        }
        continue;
      }
      if (/^#?\w+$/.test(rhs)) {
        const sourceAttr = resolveName(rhs, names);
        if (sourceAttr in item) {
          item[attr] = item[sourceAttr];
        } else {
          delete item[attr];
        }
        continue;
      }
      throw new Error(`simulatedDdb: unsupported SET right-hand side "${rhs}"`);
    }
    setSection.push(setPart); // retained for debuggability/inspection
  }

  if (removePart.length > 0) {
    for (const pathToken of removePart.split(',').map((p) => p.trim()).filter(Boolean)) {
      const attr = resolveName(pathToken, names);
      delete item[attr];
      removePaths.push(attr);
    }
  }

  void setSection;
  void removePaths;
}

/** In-memory, transaction-aware simulation of a conditional write store. */
export class SimulatedDynamo {
  private tables: SimTables;

  constructor(tables: SimTables = {}) {
    this.tables = cloneTables(tables);
  }

  /** Deep clone of the current table state (safe to assert against). */
  snapshot(): SimTables {
    return cloneTables(this.tables);
  }

  /** Clone of the stored item for a command-style key, or undefined. */
  getItem(tableName: string, key: Record<string, unknown>): SimItem | undefined {
    const record = this.tables[tableName]?.[keyOf(key)];
    return record === undefined ? undefined : structuredClone(record);
  }

  /**
   * Execute a single conditional UpdateItem write. Throws
   * SimulatedConditionalCheckFailedError and changes nothing when the
   * condition fails; otherwise applies the update (upserting the item from
   * its Key attributes when it does not yet exist).
   */
  update(input: UpdateWriteLike): void {
    const draft = cloneTables(this.tables);
    const item = this.ensureItemRef(draft, input);
    if (
      !evaluateCondition(
        item,
        input.ConditionExpression,
        input.ExpressionAttributeNames,
        input.ExpressionAttributeValues,
      )
    ) {
      throw new SimulatedConditionalCheckFailedError();
    }
    this.applyToItem(draft, input);
    this.tables = draft;
  }

  /**
   * Execute a TransactWriteItems command with all-or-nothing semantics.
   * Conditions for every item are evaluated against the pre-transaction
   * state; only when all of them pass are the updates applied and committed.
   * On any failure a SimulatedTransactionCanceledError is thrown, carrying
   * the first failing item's index and every item's cancellation reason, and
   * the table state is left completely unchanged.
   */
  transactWrite(input: TransactWriteInputLike): void {
    const draft = cloneTables(this.tables);
    const reasons: string[] = [];
    let failedIndex = -1;

    input.TransactItems.forEach((transactItem, index) => {
      if (transactItem.Update === undefined) {
        throw new Error(
          `simulatedDdb: transact item ${index} is not an Update write (only Update items are supported)`,
        );
      }
      const item = this.lookupItemRef(draft, transactItem.Update);
      const passes = evaluateCondition(
        item,
        transactItem.Update.ConditionExpression,
        transactItem.Update.ExpressionAttributeNames,
        transactItem.Update.ExpressionAttributeValues,
      );
      reasons.push(
        passes ? CANCELLATION_NONE : CANCELLATION_CONDITIONAL_CHECK_FAILED,
      );
      if (!passes && failedIndex < 0) failedIndex = index;
    });

    if (failedIndex >= 0) {
      throw new SimulatedTransactionCanceledError(failedIndex, reasons);
    }

    for (const transactItem of input.TransactItems) {
      // Verified non-undefined in the pass above.
      this.applyToItem(draft, transactItem.Update as UpdateWriteLike);
    }
    this.tables = draft;
  }

  private lookupItemRef(
    tables: SimTables,
    input: UpdateWriteLike,
  ): SimItem | undefined {
    return tables[input.TableName]?.[keyOf(input.Key)];
  }

  private ensureItemRef(tables: SimTables, input: UpdateWriteLike): SimItem {
    const table = (tables[input.TableName] ??= {});
    const recordKey = keyOf(input.Key);
    const existing = table[recordKey];
    if (existing !== undefined) return existing;
    const created: SimItem = { ...input.Key };
    table[recordKey] = created;
    return created;
  }

  private applyToItem(tables: SimTables, input: UpdateWriteLike): void {
    const item = this.ensureItemRef(tables, input);
    if (input.UpdateExpression !== undefined && input.UpdateExpression.trim() !== '') {
      applyUpdate(
        item,
        input.UpdateExpression,
        input.ExpressionAttributeNames,
        input.ExpressionAttributeValues,
      );
    }
  }
}
