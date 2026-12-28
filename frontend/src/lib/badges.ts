export type UnitStatus = 'OPEN' | 'CLAIMED' | 'PICKED_UP' | 'DELIVERED' | 'CANCELLED';

const BADGE_CLASSES: Record<UnitStatus, string> = {
  OPEN: 'badge badge--open',
  CLAIMED: 'badge badge--claimed',
  PICKED_UP: 'badge badge--picked-up',
  DELIVERED: 'badge badge--delivered',
  CANCELLED: 'badge badge--cancelled',
};

const BADGE_LABELS: Record<UnitStatus, string> = {
  OPEN: 'Open',
  CLAIMED: 'Claimed',
  PICKED_UP: 'Picked up',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

export function badgeClass(status: UnitStatus): string {
  return BADGE_CLASSES[status] ?? 'badge';
}

export function badgeLabel(status: UnitStatus): string {
  return BADGE_LABELS[status] ?? status;
}
