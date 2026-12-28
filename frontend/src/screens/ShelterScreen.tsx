import { useState } from 'react';
import type { UserProfile } from '../lib/database.types';
import type { NeedUnit, UnitStatus } from '../lib/database.types';
import { usePolling } from '../hooks/usePolling';
import { listNeedUnits, createNeedUnits } from '../api/queries';
import { editNeed } from '../api/mutations';
import { friendlyError } from '../api/errors';
import { StatusBadge } from '../components/StatusBadge';
import { ToastContainer } from '../components/Toast';
import { useToast } from '../hooks/useToast';
import { SkeletonList } from '../components/Skeleton';
import { UNIT_SIZE, splitIntoUnits } from '../lib/units';

interface Props { profile: UserProfile }

const TIMELINE_STEPS: { status: UnitStatus; label: string }[] = [
  { status: 'OPEN',      label: 'Posted'   },
  { status: 'CLAIMED',   label: 'Claimed'  },
  { status: 'PICKED_UP', label: 'En route' },
  { status: 'DELIVERED', label: 'Delivered'},
];

const STATUS_ORDER: Record<UnitStatus, number> = {
  OPEN: 0, CLAIMED: 1, PICKED_UP: 2, DELIVERED: 3, CANCELLED: -1,
};

function StatusTimeline({ status }: { status: UnitStatus }) {
  if (status === 'CANCELLED') return <span className="tag">Cancelled</span>;
  const cur = STATUS_ORDER[status];
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 0 }}>
      {TIMELINE_STEPS.map((step, i) => {
        const stepIdx = STATUS_ORDER[step.status];
        const done    = stepIdx < cur;
        const active  = stepIdx === cur;
        return (
          <div key={step.status} style={{ display: 'flex', alignItems: 'flex-start' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <div
                className={`timeline-dot${done ? ' timeline-dot--done' : active ? ' timeline-dot--active' : ''}`}
                aria-label={step.label + (active ? ' (current)' : done ? ' (done)' : '')}
              >
                {done ? '✓' : stepIdx + 1}
              </div>
              <span className={`timeline-label${active ? ' timeline-label--active' : ''}`}>
                {step.label}
              </span>
            </div>
            {i < TIMELINE_STEPS.length - 1 && (
              <div
                className={`timeline-line${done ? ' timeline-line--done' : ''}`}
                style={{ marginTop: 11 }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

export function ShelterScreen({ profile }: Props) {
  const [itemType, setItemType] = useState<'blanket' | 'jacket'>('blanket');
  const [qty, setQty]           = useState(10);
  const [posting, setPosting]   = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const { toasts, showToast } = useToast();
  const { data: units = [], error: loadError, refresh } = usePolling(() =>
    listNeedUnits().then(all => all.filter(u => u.shelter_id === profile.place_id))
  );
  const loading = units.length === 0 && loadError === null;

  const unitSize = UNIT_SIZE[itemType];
  const unitCount = splitIntoUnits(itemType, qty).length;

  function stepQty(delta: number) {
    setQty(prev => Math.max(1, prev + delta));
  }

  async function handlePost(e: React.FormEvent) {
    e.preventDefault();
    if (qty < 1) return;
    setPosting(true);
    try {
      const chunks = splitIntoUnits(itemType, qty);
      await createNeedUnits(
        chunks.map(q => ({ shelter_id: profile.place_id!, item_type: itemType, quantity: q }))
      );
      showToast(`Posted ${qty} ${itemType}s across ${unitCount} unit${unitCount !== 1 ? 's' : ''}`, 'success');
      refresh();
    } catch (err) {
      showToast((err as Error).message, 'error', 5000);
    } finally {
      setPosting(false);
    }
  }

  async function handleCancel(unit: NeedUnit) {
    setCancellingId(unit.id);
    const res = await editNeed([unit.id], 'CANCEL', profile.user_id, [], 'Shelter cancelled');
    setCancellingId(null);
    if (!res.ok) showToast(friendlyError(res), 'error');
    else { showToast('Unit cancelled', 'info'); refresh(); }
  }

  const active    = units.filter(u => u.status !== 'CANCELLED');
  const cancelled = units.filter(u => u.status === 'CANCELLED');

  return (
    <div className="screen">
      {/* Post a need */}
      <section className="section" aria-labelledby="post-title">
        <h2 className="section-title" id="post-title">Post a need</h2>

        <form onSubmit={handlePost} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
          {/* Item type toggle */}
          <div>
            <p className="field-label" style={{ marginBottom: 'var(--sp-2)' }}>Item type</p>
            <div style={{ display: 'flex', gap: 'var(--sp-2)' }}>
              {(['blanket', 'jacket'] as const).map(t => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setItemType(t)}
                  className={`btn btn--outline${itemType === t ? ' selected' : ''}`}
                  style={itemType === t ? { background: 'var(--clr-primary-light)', borderColor: 'var(--clr-primary)', color: 'var(--clr-primary)' } : {}}
                  aria-pressed={itemType === t}
                >
                  {t === 'blanket' ? '🛏 Blankets' : '🧥 Jackets'}
                </button>
              ))}
            </div>
          </div>

          {/* Quantity stepper */}
          <div>
            <p className="field-label" style={{ marginBottom: 'var(--sp-2)' }}>Quantity needed</p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-4)', flexWrap: 'wrap' }}>
              <div className="qty-stepper" role="group" aria-label="Quantity">
                <button type="button" className="qty-stepper__btn" onClick={() => stepQty(-unitSize)} disabled={qty <= unitSize} aria-label="Decrease quantity">−</button>
                <input
                  type="number" className="qty-stepper__val"
                  value={qty} min={1}
                  onChange={e => setQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  aria-label="Quantity"
                />
                <button type="button" className="qty-stepper__btn" onClick={() => stepQty(unitSize)} aria-label="Increase quantity">+</button>
              </div>
              <p className="hint">
                = {unitCount} unit{unitCount !== 1 ? 's' : ''} of {unitSize}
              </p>
            </div>
          </div>

          <button
            type="submit"
            className={`btn btn--primary btn--lg${posting ? ' btn--loading' : ''}`}
            disabled={posting}
            style={{ alignSelf: 'flex-start' }}
          >
            {!posting && 'Post need'}
          </button>
        </form>
      </section>

      {/* Active needs */}
      <section className="section" aria-labelledby="needs-title">
        <div className="section-header">
          <h2 className="section-title" id="needs-title">Active needs</h2>
          {active.length > 0 && <span className="section-count">{active.length}</span>}
        </div>

        {loadError && (
          <p className="hint" style={{ color: 'var(--clr-danger)' }}>Could not load — retrying…</p>
        )}
        {!loadError && units.length === 0 && loading && <SkeletonList />}
        {!loading && active.length === 0 && (
          <div className="empty-state">
            <span className="empty-state-icon">📋</span>
            <p className="empty-state-title">No active needs</p>
            <p className="empty-state-text">Post a need above and volunteers will see it right away.</p>
          </div>
        )}

        {active.map(unit => (
          <div key={unit.id} className="unit-card">
            <div className="unit-row" style={{ justifyContent: 'space-between' }}>
              <div>
                <p className="unit-title">{unit.quantity} {unit.item_type}s</p>
                {unit.volunteer_display_name && unit.status !== 'OPEN' && (
                  <p className="unit-meta">👤 {unit.volunteer_display_name}</p>
                )}
              </div>
              <StatusBadge status={unit.status} />
            </div>

            <StatusTimeline status={unit.status} />

            {unit.needs_changed && (
              <div className="banner banner--alert">
                <span className="banner-icon">⚠️</span>
                <span className="banner-body">Volunteer alerted of your change.</span>
              </div>
            )}

            {(unit.status === 'OPEN' || unit.status === 'CLAIMED') && (
              <button
                className={`btn btn--danger btn--sm${cancellingId === unit.id ? ' btn--loading' : ''}`}
                disabled={cancellingId === unit.id}
                onClick={() => handleCancel(unit)}
                style={{ alignSelf: 'flex-start' }}
              >
                {cancellingId !== unit.id && 'Cancel need'}
              </button>
            )}
          </div>
        ))}
      </section>

      {/* Cancelled (collapsed) */}
      {cancelled.length > 0 && (
        <details className="section" style={{ cursor: 'pointer' }}>
          <summary className="section-title" style={{ listStyle: 'none', userSelect: 'none' }}>
            Cancelled ({cancelled.length})
          </summary>
          {cancelled.map(unit => (
            <div key={unit.id} className="unit-card" style={{ opacity: .6 }}>
              <div className="unit-row">
                <StatusBadge status="CANCELLED" />
                <span className="unit-meta">{unit.quantity} {unit.item_type}s</span>
              </div>
            </div>
          ))}
        </details>
      )}

      <ToastContainer toasts={toasts} />
    </div>
  );
}
