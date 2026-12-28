import { useState } from 'react';
import type { UserProfile } from '../lib/database.types';
import { usePolling } from '../hooks/usePolling';
import { listNeedUnits, listShelters, listCollectionPoints } from '../api/queries';
import { claimUnit, pickUpUnit, deliverUnit } from '../api/mutations';
import { friendlyError } from '../api/errors';
import { StatusBadge } from '../components/StatusBadge';
import { AlertBanner } from '../components/AlertBanner';
import { MapsNavigateLink } from '../components/MapsNavigateLink';
import { TransportModeSelect, TRANSPORT_CAPS, type TransportMode } from '../components/TransportModeSelect';
import { CapacityBar } from '../components/CapacityBar';
import { ToastContainer } from '../components/Toast';
import { useToast } from '../hooks/useToast';
import { SkeletonCard } from '../components/Skeleton';

interface Props { profile: UserProfile }

type Tab = 'available' | 'mine';

async function fetchAll() {
  const [units, shelters, cps] = await Promise.all([
    listNeedUnits(), listShelters(), listCollectionPoints(),
  ]);
  return { units, shelters, cps };
}

export function VolunteerScreen({ profile }: Props) {
  const [mode, setMode]           = useState<TransportMode>('bike');
  const [tab, setTab]             = useState<Tab>('available');
  const [busy, setBusy]           = useState<string | null>(null);
  const [selectedCP, setSelectedCP] = useState<Record<string, string>>({});
  const [dismissedAlerts, setDismissedAlerts] = useState<Set<string>>(new Set());

  const { toasts, showToast } = useToast();
  const { data, error: loadError, refresh } = usePolling(fetchAll);

  const loading  = data === undefined;
  const units    = data?.units    ?? [];
  const shelters = data?.shelters ?? [];
  const cps      = data?.cps      ?? [];

  const shelterMap = Object.fromEntries(shelters.map(s => [s.id, s]));
  const cpMap      = Object.fromEntries(cps.map(c => [c.id, c]));

  const myActive  = units.filter(u => u.claimed_by === profile.user_id && (u.status === 'CLAIMED' || u.status === 'PICKED_UP'));
  const openUnits = units.filter(u => u.status === 'OPEN');
  const atCap     = myActive.length >= TRANSPORT_CAPS[mode];

  async function handleClaim(unitId: string) {
    const cpId = selectedCP[unitId];
    if (!cpId) { showToast('Select a collection point first.', 'error'); return; }
    setBusy(unitId);
    const res = await claimUnit(unitId, cpId, mode, profile.user_id, profile.display_name);
    setBusy(null);
    if (!res.ok) {
      showToast(friendlyError(res), 'error', 4000);
    } else {
      showToast('Unit claimed — head to the collection point!', 'success');
      setTab('mine');
      refresh();
    }
  }

  async function handlePickUp(unitId: string) {
    setBusy(unitId);
    const res = await pickUpUnit(unitId, profile.user_id);
    setBusy(null);
    if (!res.ok) showToast(friendlyError(res), 'error');
    else { showToast('Picked up ✓', 'success'); refresh(); }
  }

  async function handleDeliver(unitId: string) {
    setBusy(unitId);
    const res = await deliverUnit(unitId, profile.user_id);
    setBusy(null);
    if (!res.ok) showToast(friendlyError(res), 'error');
    else { showToast('Delivered! Great work 🎉', 'success', 4000); refresh(); }
  }

  function dismissAlert(unitId: string) {
    setDismissedAlerts(prev => new Set([...prev, unitId]));
  }

  return (
    <div className="screen">
      {loadError && (
        <div className="banner banner--error" role="alert">
          <span className="banner-icon">❌</span>
          <span className="banner-body">Could not load data — retrying…</span>
        </div>
      )}

      {/* Transport + capacity */}
      <section className="section" aria-label="Transport mode">
        <div className="section-header">
          <span className="section-title">Transport mode</span>
        </div>
        <TransportModeSelect value={mode} onChange={setMode} />
        <CapacityBar mode={mode} active={myActive.length} />
      </section>

      {/* Tab switcher */}
      <div style={{ display: 'flex', gap: '0', borderRadius: 'var(--radius)', overflow: 'hidden', border: '1.5px solid var(--clr-border)' }}>
        <TabBtn active={tab === 'available'} onClick={() => setTab('available')} count={openUnits.length}>
          Available
        </TabBtn>
        <TabBtn active={tab === 'mine'} onClick={() => setTab('mine')} count={myActive.length} accent>
          My deliveries
        </TabBtn>
      </div>

      {/* ── AVAILABLE TAB ── */}
      {tab === 'available' && (
        <section className="section" aria-label="Available units">
          {loading && <SkeletonCard count={3} />}
          {!loading && openUnits.length === 0 && (
            <div className="empty-state">
              <span className="empty-state-icon">📭</span>
              <p className="empty-state-title">No open requests right now</p>
              <p className="empty-state-text">Shelters haven't posted any needs yet, or all units are claimed. Check back soon.</p>
            </div>
          )}
          {openUnits.map(unit => {
            const shelter  = shelterMap[unit.shelter_id];
            const cpId     = selectedCP[unit.id] ?? '';
            const cpStock  = cpId ? (cpMap[cpId]?.[unit.item_type === 'blanket' ? 'stock_available_blanket' : 'stock_available_jacket'] ?? 0) : null;
            const noStock  = cpStock !== null && cpStock < unit.quantity;
            return (
              <div key={unit.id} className="unit-card">
                <div className="unit-row">
                  <StatusBadge status="OPEN" />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p className="unit-title">{unit.quantity} {unit.item_type}s</p>
                    <p className="unit-meta">for {shelter?.name ?? '—'}</p>
                  </div>
                </div>

                <label htmlFor={`cp-${unit.id}`} className="sr-only">Pick up from</label>
                <select
                  id={`cp-${unit.id}`}
                  value={cpId}
                  onChange={e => setSelectedCP(p => ({ ...p, [unit.id]: e.target.value }))}
                  aria-label="Pick up from"
                >
                  <option value="">— choose collection point —</option>
                  {cps.map(c => {
                    const avail = unit.item_type === 'blanket' ? c.stock_available_blanket : c.stock_available_jacket;
                    return (
                      <option key={c.id} value={c.id} disabled={avail < unit.quantity}>
                        {c.name} ({avail} available{avail < unit.quantity ? ' — not enough' : ''})
                      </option>
                    );
                  })}
                </select>

                {noStock && (
                  <p className="hint" style={{ color: 'var(--clr-danger)' }}>Not enough stock at this point.</p>
                )}

                <button
                  className={`btn btn--primary btn--lg btn--full${busy === unit.id ? ' btn--loading' : ''}`}
                  disabled={atCap || busy === unit.id || !cpId || noStock}
                  onClick={() => handleClaim(unit.id)}
                  aria-label={`Claim ${unit.quantity} ${unit.item_type}s for ${shelter?.name}`}
                >
                  {busy !== unit.id && (atCap ? '🔒 At capacity' : 'Claim')}
                </button>
              </div>
            );
          })}
        </section>
      )}

      {/* ── MY DELIVERIES TAB ── */}
      {tab === 'mine' && (
        <section className="section" aria-label="My active deliveries">
          {loading && <SkeletonCard count={2} />}
          {!loading && myActive.length === 0 && (
            <div className="empty-state">
              <span className="empty-state-icon">🚀</span>
              <p className="empty-state-title">No active deliveries</p>
              <p className="empty-state-text">Switch to "Available" to claim a unit.</p>
            </div>
          )}
          {myActive.map(unit => {
            const shelter = shelterMap[unit.shelter_id];
            const cp      = cpMap[unit.collection_point_id ?? ''];
            const dest    = unit.status === 'PICKED_UP' ? shelter : cp;
            const alertDismissed = dismissedAlerts.has(unit.id);
            return (
              <div key={unit.id} className="unit-card">
                {/* Alert banner */}
                {unit.needs_changed && !alertDismissed && (
                  <AlertBanner
                    message={unit.alert_message ?? 'Shelter changed their need.'}
                    onDismiss={() => dismissAlert(unit.id)}
                  />
                )}

                <div className="unit-row">
                  <StatusBadge status={unit.status} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p className="unit-title">{unit.quantity} {unit.item_type}s</p>
                    <p className="unit-meta">{shelter?.name ?? '—'}</p>
                  </div>
                  {dest && (
                    <MapsNavigateLink
                      lat={dest.lat} lng={dest.lng}
                      label={unit.status === 'PICKED_UP' ? 'To shelter' : 'To pickup'}
                    />
                  )}
                </div>

                {/* Step hint */}
                <p className="unit-meta">
                  {unit.status === 'CLAIMED'
                    ? `📦 Go to ${cp?.name ?? 'collection point'} to pick up`
                    : `🏠 Deliver to ${shelter?.name ?? 'shelter'}`}
                </p>

                <div className="unit-actions">
                  {unit.status === 'CLAIMED' && (
                    <button
                      className={`btn btn--primary btn--lg${busy === unit.id ? ' btn--loading' : ''}`}
                      disabled={busy === unit.id}
                      onClick={() => handlePickUp(unit.id)}
                    >
                      {busy !== unit.id && '✓ Picked up'}
                    </button>
                  )}
                  {unit.status === 'PICKED_UP' && (
                    <button
                      className={`btn btn--success btn--lg${busy === unit.id ? ' btn--loading' : ''}`}
                      disabled={busy === unit.id}
                      onClick={() => handleDeliver(unit.id)}
                    >
                      {busy !== unit.id && '✓ Delivered'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      <ToastContainer toasts={toasts} />
    </div>
  );
}

function TabBtn({
  children,
  active,
  onClick,
  count,
  accent,
}: {
  children: React.ReactNode;
  active: boolean;
  onClick: () => void;
  count: number;
  accent?: boolean;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      style={{
        flex: 1,
        padding: 'var(--sp-3) var(--sp-4)',
        border: 'none',
        borderBottom: active ? '2px solid var(--clr-primary)' : '2px solid transparent',
        background: active ? 'var(--clr-primary-light)' : 'var(--clr-surface)',
        color: active ? 'var(--clr-primary)' : 'var(--clr-text-muted)',
        fontWeight: active ? 'var(--fw-semi)' : 'var(--fw-normal)',
        fontSize: 'var(--text-sm)',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 'var(--sp-2)',
        transition: 'all var(--transition)',
      }}
    >
      {children}
      {count > 0 && (
        <span style={{
          background: active ? (accent ? 'var(--clr-primary)' : 'var(--clr-primary)') : 'var(--clr-border)',
          color: active ? '#fff' : 'var(--clr-text-muted)',
          borderRadius: 'var(--radius-full)',
          padding: '1px 7px',
          fontSize: '11px',
          fontWeight: 'var(--fw-bold)',
        }}>
          {count}
        </span>
      )}
    </button>
  );
}
