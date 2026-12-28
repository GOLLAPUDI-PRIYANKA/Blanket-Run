export const TRANSPORT_CAPS = { foot: 5, bike: 15, car: 50 } as const;
export type TransportMode = keyof typeof TRANSPORT_CAPS;
