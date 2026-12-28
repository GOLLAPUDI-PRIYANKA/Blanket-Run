import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { createUserProfile } from '../api/queries';
import type { UserRole } from '../lib/database.types';
import type { User } from '@supabase/supabase-js';

interface Props {
  user: User;
  onCreated: () => void;
}

const ROLES: { value: UserRole; icon: string; label: string; desc: string }[] = [
  { value: 'volunteer',        icon: '🙋', label: 'Volunteer',        desc: 'Pick up and deliver items' },
  { value: 'shelter',          icon: '🏠', label: 'Shelter',          desc: 'Post needs and track deliveries' },
  { value: 'collection_point', icon: '📦', label: 'Collection Point', desc: 'Manage stock and confirm pickups' },
];

export function RoleSelection({ user, onCreated }: Props) {
  const [role, setRole]           = useState<UserRole | null>(null);
  const [displayName, setDisplay] = useState('');
  const [placeId, setPlaceId]     = useState('');
  const [places, setPlaces]       = useState<{ id: string; name: string }[]>([]);
  const [saving, setSaving]       = useState(false);
  const [error, setError]         = useState<string | null>(null);

  async function pickRole(r: UserRole) {
    setRole(r); setPlaceId(''); setError(null);
    if (r === 'shelter') {
      const { data } = await supabase.from('shelters').select('id,name').order('name');
      setPlaces((data ?? []) as { id: string; name: string }[]);
    } else if (r === 'collection_point') {
      const { data } = await supabase.from('collection_points').select('id,name').order('name');
      setPlaces((data ?? []) as { id: string; name: string }[]);
    } else {
      setPlaces([]);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!role || !displayName.trim()) { setError('Enter your display name.'); return; }
    if ((role === 'shelter' || role === 'collection_point') && !placeId) {
      setError('Select the place you manage.'); return;
    }
    setSaving(true); setError(null);
    try {
      await createUserProfile({ user_id: user.id, role, display_name: displayName.trim(), place_id: placeId || null });
      onCreated();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const chosen = ROLES.find(r => r.value === role);

  return (
    <div className="role-selection">
      <div className="card">
        <h2 className="role-selection-title">Welcome to Blanket Run</h2>
        <p className="role-selection-sub">Choose your role to get started.</p>

        {error && (
          <div className="banner banner--error" role="alert" style={{ marginBottom: 'var(--sp-4)' }}>
            <span className="banner-icon">❌</span>
            <span className="banner-body">{error}</span>
            <button className="banner-dismiss" onClick={() => setError(null)} aria-label="Dismiss">×</button>
          </div>
        )}

        {!role ? (
          <div className="role-buttons">
            {ROLES.map(r => (
              <button key={r.value} className="btn btn--role" onClick={() => pickRole(r.value)}>
                <span className="role-icon" aria-hidden="true">{r.icon}</span>
                <strong>{r.label}</strong>
                <span style={{ fontSize: 'var(--text-xs)', color: 'var(--clr-text-muted)', fontWeight: 'var(--fw-normal)' }}>{r.desc}</span>
              </button>
            ))}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="form-stack">
            <div className="role-chosen">
              <span>{chosen?.icon}</span>
              <strong>{chosen?.label}</strong>
              <button type="button" className="btn btn--link" onClick={() => setRole(null)} style={{ marginLeft: 'auto' }}>
                Change
              </button>
            </div>

            <div className="divider" />

            <div className="field">
              <label htmlFor="display-name" className="field-label">Your name</label>
              <input
                id="display-name"
                type="text" value={displayName}
                onChange={e => setDisplay(e.target.value)}
                required maxLength={60}
                placeholder="How volunteers will see you"
                autoFocus
              />
            </div>

            {(role === 'shelter' || role === 'collection_point') && (
              <div className="field">
                <label htmlFor="place-select" className="field-label">
                  {role === 'shelter' ? 'Your shelter' : 'Your collection point'}
                </label>
                <select
                  id="place-select"
                  value={placeId}
                  onChange={e => setPlaceId(e.target.value)}
                  required
                >
                  <option value="">— select —</option>
                  {places.map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="submit"
              className={`btn btn--primary btn--lg${saving ? ' btn--loading' : ''}`}
              disabled={saving}
            >
              {!saving && 'Continue →'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
