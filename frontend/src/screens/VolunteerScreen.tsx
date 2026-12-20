import { useState } from 'react';
import type { UserProfile } from '../lib/database.types';
import { usePolling } from '../hooks/usePolling';
import { listNeedUnits, listShelters, listCollectionPoints } from '../api/queries';
import { claimUnit, pickUpUnit, deliverUnit } from '../api/mutations';
import { friendlyError } from '../api/errors';
import { StatusBadge } from '../components/StatusBadge';
import { AlertBanner } from '../components/AlertBanner';
import { ErrorBanner } from '../components/ErrorBanner';
import { MapsNavigateLink } from '../components/MapsNavigateLink';
import {
  TransportModeSelect,
  TRANSPORT_CAPS,
  type TransportMode,
} from '../components/TransportModeSelect';
import { UNIT_SIZE } from '../lib/units';

interface Props { profile: UserProfile }

async function fetchAll() {
  const [units, shelters, cps] = await Promise.all([
    listNeedUnits(), listShelters(), listCollectionPoints(),
  ]);
  return { units, shelters, cps };
}

export function VolunteerScreen({ profile }: Props) {
  const [mode, setMode]           = useState<TransportMode>('bike');
  const [error, setError]         = useState<string | null>(null);
  const [busy, setBusy]           = useState<string | null>(null);
  const [selectedCP, setSelectedCP] = useState<Record<string, string>>({});

  const { data, refresh } = usePolling(fetchAll);
  const units    = data?.units   ?? [];
  const shelters = data?.shelters ?? [];
  const cps      = data?.cps     ?? [];

  const shelterMap = Object.fromEntries(shelters.map(s => [s.id, s]));
  const cpMap      = Object.fromEntries(cps.map(c => [c.id, c]));

  const myActive = units.filter(
    u => u.claimed_by === profile.user_id &&
         (u.status === 'CLAIMED' || u.status === 'PICKED_UP'),
  );
  const openUnits = units.filter(u => u.status === 'OPEN');
  const atCap = myActive.length >= TRANSPORT_CAPS[mode];

  async function handleClaim(unitId: string) {
    const cpId = selectedCP[unitId] ?? cps[0]?.id;
    if (!cpId) { setError('Select a collection point first.'); return; }
    setBusy(unitId); setError(null);
    const res = await claimUnit(unitId, cpId, mode, profile.user_id, profile.display_name);
    setBusy(null);
    if (!res.ok) setError(friendlyError(res)); else refresh();
  }

  async function handlePickUp(unitId: string) {
    setBusy(unitId); setError(null);
    const res = await pickUpUnit(unitId, profile.user_id);
    setBusy(null);
    if (!res.ok) setError(friendlyError(res)); else refresh();
  }

  async function handleDeliver(unitId: string) {
    setBusy(unitId); setError(null);
    const res = await deliverUnit(unitId, profile.user_id);
    setBusy(null);
    if (!res.ok) setError(friendlyError(res)); else refresh();
  }

  return (
    <div className="screen volunteer-screen">
      <h2>Volunteer – {profile.display_name}</h2>
      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <TransportModeSelect value={mode} onChange={setMode} />

      {myActive.length > 0 && (
        <section className="section">
          <h3>My active claims ({myActive.length} / {TRANSPORT_CAPS[mode]})</h3>
          {myActive.map(unit => {
            const shelter = shelterMap[unit.shelter_id];
            const cp      = cpMap[unit.collection_point_id ?? ''];
            const dest    = unit.status === 'PICKED_UP' ? shelter : cp;
            return (
              <div key={unit.id} className="card unit-card">
                <div className="unit-row">
                  <StatusBadge status={unit.status} />
                  <span>
                    <strong>{unit.quantity} {unit.item_type}s</strong>
                    {' → '}{shelter?.name ?? '—'}
                  </span>
                  {dest && (
                    <MapsNavigateLink
                      lat={dest.lat}
                      lng={dest.lng}
                      label={unit.status === 'PICKED_UP' ? 'Deliver' : 'Pick up'}
                    />
                  )}
                </div>
                {unit.needs_changed && (
                  <AlertBanner message={unit.alert_message ?? 'Shelter changed their need.'} />
                )}
                <div className="unit-actions">
                  {unit.status === 'CLAIMED' && (
                    <button className="btn btn--primary" disabled={busy === unit.id}
                      onClick={() => handlePickUp(unit.id)}>
                      {busy === unit.id ? '…' : '✓ Picked up'}
                    </button>
                  )}
                  {unit.status === 'PICKED_UP' && (
                    <button className="btn btn--success" disabled={busy === unit.id}
                      onClick={() => handleDeliver(unit.id)}>
                      {busy === unit.id ? '…' : '✓ Delivered'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      <section className="section">
        <h3>
          Available units
          {atCap && <span className="tag tag--warn"> At capacity</span>}
        </h3>
        {openUnits.length === 0 && (
          <p className="empty">No open units right now — check back soon.</p>
        )}
        {openUnits.map(unit => {
          const shelter = shelterMap[unit.shelter_id];
          const unitSize = UNIT_SIZE[unit.item_type];
          return (
            <div key={unit.id} className="card unit-card">
              <div className="unit-row">
                <StatusBadge status="OPEN" />
                <span>
                  <strong>{unit.quantity} {unit.item_type}s</strong>
                  {' (1 unit = '}{unitSize}{')'} for {shelter?.name ?? '—'}
                </span>
              </div>
              <div className="unit-row">
                <label className="inline-label">
                  Pick up from:
                  <select
                    value={selectedCP[unit.id] ?? ''}
                    onChange={e =>
                      setSelectedCP(p => ({ ...p, [unit.id]: e.target.value }))
                    }
                  >
                    <option value="">— choose —</option>
                    {cps.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name} (
                        {unit.item_type === 'blanket'
                          ? c.stock_available_blanket
                          : c.stock_available_jacket}{' '}
                        available)
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="btn btn--primary"
                  disabled={atCap || busy === unit.id || !selectedCP[unit.id]}
                  onClick={() => handleClaim(unit.id)}
                >
                  {busy === unit.id ? '…' : 'Claim'}
                </button>
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
