import { useState } from 'react';
import type { UserProfile } from '../lib/database.types';
import { usePolling } from '../hooks/usePolling';
import { listNeedUnits, listCollectionPoints, updateStock } from '../api/queries';
import { pickUpUnit } from '../api/mutations';
import { friendlyError } from '../api/errors';
import { StatusBadge } from '../components/StatusBadge';
import { ErrorBanner } from '../components/ErrorBanner';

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
  const [error, setError]       = useState<string | null>(null);

  const { data, refresh } = usePolling(() => fetchData(profile.place_id ?? ''));
  const units = data?.units ?? [];
  const cp    = data?.cp ?? null;

  async function handleSaveStock(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      await updateStock(
        profile.place_id!,
        parseInt(blankets, 10) || 0,
        parseInt(jackets, 10)  || 0,
      );
      refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handlePickup(unitId: string) {
    setBusy(unitId); setError(null);
    const res = await pickUpUnit(unitId, profile.user_id);
    setBusy(null);
    if (!res.ok) setError(friendlyError(res)); else refresh();
  }

  const claimed = units.filter(u => u.status === 'CLAIMED');
  const all     = units.filter(u => u.status !== 'CANCELLED');

  return (
    <div className="screen cp-screen">
      <h2>Collection Point – {profile.display_name}</h2>
      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      {cp && (
        <section className="section stock-overview">
          <h3>Stock overview</h3>
          <div className="stock-grid">
            <div className="stock-cell">
              <span className="stock-label">Available</span>
              <span className="stock-val">
                {cp.stock_available_blanket} blankets / {cp.stock_available_jacket} jackets
              </span>
            </div>
            <div className="stock-cell">
              <span className="stock-label">Reserved</span>
              <span className="stock-val">
                {cp.stock_reserved_blanket} blankets / {cp.stock_reserved_jacket} jackets
              </span>
            </div>
            <div className="stock-cell">
              <span className="stock-label">Delivered</span>
              <span className="stock-val">
                {cp.stock_delivered_blanket} blankets / {cp.stock_delivered_jacket} jackets
              </span>
            </div>
          </div>
        </section>
      )}

      <section className="section">
        <h3>Update available stock</h3>
        <form onSubmit={handleSaveStock} className="stock-form">
          <label>
            Blankets available
            <input type="number" min={0} value={blankets}
              onChange={e => setBlankets(e.target.value)}
              placeholder={String(cp?.stock_available_blanket ?? 0)} />
          </label>
          <label>
            Jackets available
            <input type="number" min={0} value={jackets}
              onChange={e => setJackets(e.target.value)}
              placeholder={String(cp?.stock_available_jacket ?? 0)} />
          </label>
          <button className="btn btn--primary" type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save stock'}
          </button>
        </form>
      </section>

      {claimed.length > 0 && (
        <section className="section">
          <h3>Ready for pickup ({claimed.length})</h3>
          {claimed.map(unit => (
            <div key={unit.id} className="card unit-card">
              <div className="unit-row">
                <StatusBadge status="CLAIMED" />
                <span>
                  {unit.quantity} {unit.item_type}s
                  {unit.volunteer_display_name && ` — ${unit.volunteer_display_name}`}
                </span>
                <button
                  className="btn btn--primary"
                  disabled={busy === unit.id}
                  onClick={() => handlePickup(unit.id)}
                >
                  {busy === unit.id ? '…' : '✓ Mark picked up'}
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      <section className="section">
        <h3>All units assigned here</h3>
        {all.length === 0 && <p className="empty">No units assigned yet.</p>}
        {all.map(unit => (
          <div key={unit.id} className="card unit-card">
            <div className="unit-row">
              <StatusBadge status={unit.status} />
              <span>{unit.quantity} {unit.item_type}s</span>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
