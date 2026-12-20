import type { UnitStatus } from '../lib/database.types';

const CLASS: Record<UnitStatus, string> = {
  OPEN:      'badge badge--open',
  CLAIMED:   'badge badge--claimed',
  PICKED_UP: 'badge badge--picked-up',
  DELIVERED: 'badge badge--delivered',
  CANCELLED: 'badge badge--cancelled',
};
const LABEL: Record<UnitStatus, string> = {
  OPEN: 'Open', CLAIMED: 'Claimed', PICKED_UP: 'Picked up',
  DELIVERED: 'Delivered', CANCELLED: 'Cancelled',
};

export function StatusBadge({ status }: { status: UnitStatus }) {
  return <span className={CLASS[status] ?? 'badge'}>{LABEL[status] ?? status}</span>;
}
