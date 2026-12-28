export const UNIT_QUANTITY = { blanket: 10, jacket: 5 } as const;
export type ItemType = keyof typeof UNIT_QUANTITY;
export const ITEM_TYPES: readonly ItemType[] = ['blanket', 'jacket'];

export const TRANSPORT_CAPS = { foot: 5, bike: 15, car: 50 } as const;
export type TransportMode = keyof typeof TRANSPORT_CAPS;
export const TRANSPORT_MODES: readonly TransportMode[] = ['foot', 'bike', 'car'];

export const CLAIM_TTL_MS = 30 * 60 * 1000;

export function isTransportCapExceeded(mode: TransportMode, activeClaims: number): boolean {
  return activeClaims >= TRANSPORT_CAPS[mode];
}
