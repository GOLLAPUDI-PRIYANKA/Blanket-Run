import { useState } from 'react';
import type { UserProfile } from '../lib/database.types';
import { usePolling } from '../hooks/usePolling';
import { listNeedUnits, createNeedUnits } from '../api/queries';
import { editNeed } from '../api/mutations';
import { friendlyError } from '../api/errors';
import { StatusBadge } from '../components/StatusBadge';
import { ErrorBanner } from '../components/ErrorBanner';
import { UNIT_SIZE, splitIntoUnits } from '../lib/units';
import type { NeedUnit } from '../lib/database.types';

interface Props { profile: UserProfile }

export function ShelterScreen({ profile }: Props) {
  const [itemType, setItemType] = useState<'blanket' | 'jacket'>('blanket');
  const [qty, setQty]           = useState('');
  const [posting, setPosting]   = useState(false);
  const [error, setError]       = useState<string | null>(null);

  const { data: units = [], refresh } = usePolling(() =>
    listNeedUnits().then(all => all.filter(u => u.shelter_id === profile.place_id))
  );

  async function handlePost(e: React.FormEvent) {
    e.preventDefault();
    const n = parseInt(qty, 10);
    if (!n || n < 1) { setError('Enter a valid quantity.'); return; }
    setPosting(true); setError(null);
    try {
      const chunks = splitIntoUnits(itemType, n);
      await createNeedUnits(
        chunks.map(q => ({ shelter_id: profile.place_id!, item_type: itemType, quantity: q }))
      );
      setQty(''); refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPosting(false);
    }
  }

  async function handleCancel(unit: NeedUnit) {
    setError(null);
    const res = await editNeed([unit.id], 'CANCEL', profile.user_id, [], 'Shelter cancelled');
    if (!res.ok) setError(friendlyError(res)); else refresh();
  }

  const active  = units.filter(u => u.status !== 'CANCELLED');
  const unitHint = UNIT_SIZE[itemType];
  const qtyNum  = parseInt(qty, 10);

  return (
    <div className="screen shelter-screen">
      <h2>Shelter – {profile.display_name}</h2>
      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      <section className="section">
        <h3>Post a need</h3>
        <form onSubmit={handlePost} className="post-form">
          <label>
            Item type
            <select value={itemType}
              onChange={e => setItemType(e.target.value as 'blanket' | 'jacket')}>
              <option value="blanket">Blankets (unit = {UNIT_SIZE.blanket})</option>
              <option value="jacket">Jackets (unit = {UNIT_SIZE.jacket})</option>
            </select>
          </label>
          <label>
            Total quantity needed
            <input type="number" min={1} step={1} value={qty}
              onChange={e => setQty(e.target.value)}
              placeholder={`e.g. ${unitHint}`} />
          </label>
          {qtyNum > 0 && (
            <p className="hint">
              → {splitIntoUnits(itemType, qtyNum).length} unit(s) of {unitHint}
            </p>
          )}
          <button className="btn btn--primary" type="submit" disabled={posting}>
            {posting ? 'Posting…' : 'Post need'}
          </button>
        </form>
      </section>

      <section className="section">
        <h3>My needs ({active.length})</h3>
        {active.length === 0 && <p className="empty">No active needs posted.</p>}
        {active.map(unit => (
          <div key={unit.id} className="card unit-card">
            <div className="unit-row">
              <StatusBadge status={unit.status} />
              <span>{unit.quantity} {unit.item_type}s</span>
              {unit.volunteer_display_name && unit.status !== 'OPEN' && (
                <span className="tag">👤 {unit.volunteer_display_name}</span>
              )}
            </div>
            {unit.needs_changed && (
              <div className="banner banner--alert">⚠️ Volunteer alerted of change.</div>
            )}
            <div className="unit-actions">
              {(unit.status === 'OPEN' || unit.status === 'CLAIMED') && (
                <button className="btn btn--danger" onClick={() => handleCancel(unit)}>
                  Cancel
                </button>
              )}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
