export const UNIT_SIZE: Record<'blanket' | 'jacket', number> = { blanket: 10, jacket: 5 };

export function splitIntoUnits(
  itemType: 'blanket' | 'jacket',
  requestedQty: number,
): number[] {
  const size = UNIT_SIZE[itemType];
  const full = Math.floor(requestedQty / size);
  const rem  = requestedQty % size;
  const result = Array<number>(full).fill(size);
  if (rem > 0) result.push(rem);
  return result;
}
