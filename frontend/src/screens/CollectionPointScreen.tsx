import { useState } from 'react';
import type { UserProfile } from '../lib/database.types';
import { usePolling } from '../hooks/usePolling';
import { listNeedUnits, listCollectionPoints, updateStock } from '../api/queries';
import { pickUpUnit } from '../api/mutations';
import { friendlyError } from '../api/errors';
import { StatusBadge } from '../components/StatusBadge';
import { ToastContainer } from '../components/Toast';
import { useToast } from '../hooks/useToast';
import { SkeletonCard } from '../components/Skeleton';

interface Props { profile: UserProfile }

async function fetchData(placeId: string) {
  const [allUnits, cps] = await Promise.all([listNeedUnits(), listCollectionPoints()]);
  const units = allUnits.filter(u => u.collection_point_id === placeId);
  const cp    = cps.find(c => c.id === placeId) ?? null;
  return { units, cp };
}

export function CollectionPointScreen({ profile }: Props) {
  const [blankets, setBlankets] = useState('');
  const [jackets, setJackets]   = useState('');
  const [saving, setSaving]     = useState(false);
  const [busy, setBusy]         = useState<string | null>(null);

  const { toasts, showToast } = useToast();
  const { data, error: loadError, refresh } = usePolling(() => fetchData(profile.place_id ?? ''));

  const loading = data === undefined;
  const units   = data?.units ?? [];
  const cp      = data?.cp ?? null;

  async function handleSaveStock(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await updateStock(
        profile.place_id!,
        parseInt(blankets, 10) || 0,
        parseInt(jackets, 10)  || 0,
      );
      showToast('Stock updated ✓', 'success');
      setBlankets(''); setJackets('');
      refresh();
    } catch (err) {
      showToast((err as Error).message, 'error', 5000);
    } finally {
      setSaving(false);
    }
  }

  async function handlePickup(unitId: string) {
    setBusy(unitId);
    const res = await pickUpUnit(unitId, profile.user_id);
    setBusy(null);
    if (!res.ok) showToast(friendlyError(res), 'error');
    else { showToast('Marked as picked up ✓', 'success'); refresh(); }
  }

  const claimed = units.filter(u => u.status === 'CLAIMED');
  const all     = units.filter(u => u.status !== 'CANCELLED');

  return (
    <div className="screen">
      {loadError && (
        <div className="banner banner--error">
          <span className="banner-icon">❌</span>
          <span className="banner-body">Could not load data — retrying…</span>
        </div>
      )}

      {/* Stat cards */}
      {loading && !cp ? (
        <div className="stock-grid"><SkeletonCard count={3} /></div>
      ) : cp ? (
        <div className="stock-grid">
          <StatCard
            kind="available"
            icon="📦"
            label="Available"
            blankets={cp.stock_available_blanket}
            jackets={cp.stock_available_jacket}
          />
          <StatCard
            kind="reserved"
            icon="🔒"
            label="Reserved"
            blankets={cp.stock_reserved_blanket}
            jackets={cp.stock_reserved_jacket}
          />
          <StatCard
            kind="delivered"
            icon="✅"
            label="Delivered"
            blankets={cp.stock_delivered_blanket}
            jackets={cp.stock_delivered_jacket}
          />
        </div>
      ) : null}

      {/* Stock update */}
      <section className="section" aria-labelledby="stock-form-title">
        <h2 className="section-title" id="stock-form-title">Update available stock</h2>
        <form onSubmit={handleSaveStock} className="stock-form">
          <div className="field">
            <label htmlFor="blankets-input" className="field-label">🛏 Blankets available</label>
            <input
              id="blankets-input"
              type="number" min={0}
              value={blankets}
              onChange={e => setBlankets(e.target.value)}
              placeholder={String(cp?.stock_available_blanket ?? 0)}
              aria-label="Blankets available"
            />
          </div>
          <div className="field">
            <label htmlFor="jackets-input" className="field-label">🧥 Jackets available</label>
            <input
              id="jackets-input"
              type="number" min={0}
              value={jackets}
              onChange={e => setJackets(e.target.value)}
              placeholder={String(cp?.stock_available_jacket ?? 0)}
              aria-label="Jackets available"
            />
          </div>
          <button
            type="submit"
            className={`btn btn--primary${saving ? ' btn--loading' : ''}`}
            disabled={saving}
            style={{ alignSelf: 'flex-end', minWidth: '120px' }}
          >
            {!saving && 'Save'}
          </button>
        </form>
      </section>

      {/* Ready for pickup */}
      {(loading || claimed.length > 0) && (
        <section className="section" aria-labelledby="pickup-title">
          <div className="section-header">
            <h2 className="section-title" id="pickup-title">Ready for pickup</h2>
            {claimed.length > 0 && <span className="section-count">{claimed.length}</span>}
          </div>

          {loading && <SkeletonCard count={2} />}
          {!loading && claimed.length === 0 && (
            <div className="empty-state">
              <span className="empty-state-icon">🙌</span>
              <p className="empty-state-title">No volunteers waiting</p>
              <p className="empty-state-text">When a volunteer claims a unit you manage, they'll appear here.</p>
            </div>
          )}
          {claimed.map(unit => (
            <div key={unit.id} className="unit-card">
              <div className="unit-row">
                <StatusBadge status="CLAIMED" />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p className="unit-title">{unit.quantity} {unit.item_type}s</p>
                  {unit.volunteer_display_name && (
                    <p className="unit-meta">👤 {unit.volunteer_display_name}</p>
                  )}
                </div>
              </div>
              <div className="unit-actions">
                <button
                  className={`btn btn--primary btn--lg btn--full${busy === unit.id ? ' btn--loading' : ''}`}
                  disabled={busy === unit.id}
                  onClick={() => handlePickup(unit.id)}
                >
                  {busy !== unit.id && '✓ Mark as picked up'}
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* All units history */}
      <section className="section" aria-labelledby="all-units-title">
        <div className="section-header">
          <h2 className="section-title" id="all-units-title">All units</h2>
          {all.length > 0 && <span className="section-count">{all.length}</span>}
        </div>
        {loading && <SkeletonCard count={2} />}
        {!loading && all.length === 0 && (
          <div className="empty-state">
            <span className="empty-state-icon">📋</span>
            <p className="empty-state-title">No units assigned yet</p>
            <p className="empty-state-text">Units will appear here once volunteers select this collection point.</p>
          </div>
        )}
        {all.map(unit => (
          <div key={unit.id} className="unit-card">
            <div className="unit-row">
              <StatusBadge status={unit.status} />
              <span className="unit-meta">{unit.quantity} {unit.item_type}s</span>
            </div>
          </div>
        ))}
      </section>

      <ToastContainer toasts={toasts} />
    </div>
  );
}

function StatCard({
  kind, icon, label, blankets, jackets,
}: {
  kind: 'available' | 'reserved' | 'delivered';
  icon: string;
  label: string;
  blankets: number;
  jackets: number;
}) {
  return (
    <div className={`stock-cell stock-cell--${kind}`}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-2)', marginBottom: 'var(--sp-1)' }}>
        <span className="stock-icon" aria-hidden="true">{icon}</span>
        <span className="stock-label">{label}</span>
      </div>
      <div className="stock-row">
        <span className="stock-val">{blankets}</span>
        <span className="stock-sub">blankets</span>
      </div>
      <div className="stock-row">
        <span className="stock-val">{jackets}</span>
        <span className="stock-sub">jackets</span>
      </div>
    </div>
  );
}
