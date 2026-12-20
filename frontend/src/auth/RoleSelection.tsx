import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { createUserProfile } from '../api/queries';
import type { UserRole } from '../lib/database.types';
import type { User } from '@supabase/supabase-js';
import { ErrorBanner } from '../components/ErrorBanner';

interface Props {
  user: User;
  onCreated: () => void;
}

export function RoleSelection({ user, onCreated }: Props) {
  const [role, setRole]           = useState<UserRole | null>(null);
  const [displayName, setDisplay] = useState('');
  const [placeId, setPlaceId]     = useState('');
  const [places, setPlaces]       = useState<{ id: string; name: string }[]>([]);
  const [saving, setSaving]       = useState(false);
  const [error, setError]         = useState<string | null>(null);

  async function pickRole(r: UserRole) {
    setRole(r); setPlaceId('');
    if (r === 'shelter') {
      const { data } = await supabase.from('shelters').select('id,name').order('name');
      setPlaces(data ?? []);
    } else if (r === 'collection_point') {
      const { data } = await supabase.from('collection_points').select('id,name').order('name');
      setPlaces(data ?? []);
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
      await createUserProfile({
        user_id: user.id,
        role,
        display_name: displayName.trim(),
        place_id: placeId || null,
      });
      onCreated();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const roleLabel: Record<UserRole, string> = {
    volunteer: '🙋 Volunteer',
    shelter: '🏠 Shelter',
    collection_point: '📦 Collection Point',
  };

  return (
    <div className="card role-selection">
      <h2>Welcome to Blanket Run</h2>
      <p>Choose your role to get started.</p>
      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      {!role ? (
        <div className="role-buttons">
          {(['volunteer', 'shelter', 'collection_point'] as UserRole[]).map(r => (
            <button key={r} className="btn btn--role" onClick={() => pickRole(r)}>{roleLabel[r]}</button>
          ))}
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="role-form">
          <p className="role-chosen">
            Role: <strong>{roleLabel[role]}</strong>{' '}
            <button type="button" className="btn btn--link" onClick={() => setRole(null)}>change</button>
          </p>
          <label>
            Display name
            <input value={displayName} onChange={e => setDisplay(e.target.value)}
              required maxLength={60} placeholder="Your name" />
          </label>
          {(role === 'shelter' || role === 'collection_point') && (
            <label>
              {role === 'shelter' ? 'Your shelter' : 'Your collection point'}
              <select value={placeId} onChange={e => setPlaceId(e.target.value)} required>
                <option value="">— select —</option>
                {places.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          )}
          <button className="btn btn--primary" type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Continue →'}
          </button>
        </form>
      )}
    </div>
  );
}
