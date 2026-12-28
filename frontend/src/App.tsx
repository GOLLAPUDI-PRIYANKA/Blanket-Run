import './App.css';
import { supabase } from './lib/supabase';
import { useAuth } from './auth/useAuth';
import { LoginScreen } from './auth/LoginScreen';
import { RoleSelection } from './auth/RoleSelection';
import { VolunteerScreen } from './screens/VolunteerScreen';
import { ShelterScreen } from './screens/ShelterScreen';
import { CollectionPointScreen } from './screens/CollectionPointScreen';

const ROLE_LABELS: Record<string, string> = {
  volunteer: 'Volunteer',
  shelter: 'Shelter',
  collection_point: 'Collection Point',
};

export default function App() {
  const { user, profile, loading, reloadProfile } = useAuth();

  if (loading) {
    return (
      <div className="splash">
        <div className="splash-spinner" role="status" aria-label="Loading" />
        <span>Loading…</span>
      </div>
    );
  }

  if (!user) return <LoginScreen />;

  if (!profile) {
    return (
      <div className="app-shell">
        <AppHeader onSignOut={() => supabase.auth.signOut()} />
        <main className="app-main">
          <RoleSelection user={user} onCreated={reloadProfile} />
        </main>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <AppHeader
        onSignOut={() => supabase.auth.signOut()}
        name={profile.display_name}
        role={profile.role}
      />
      <main className="app-main">
        {profile.role === 'volunteer'        && <VolunteerScreen profile={profile} />}
        {profile.role === 'shelter'          && <ShelterScreen profile={profile} />}
        {profile.role === 'collection_point' && <CollectionPointScreen profile={profile} />}
      </main>
    </div>
  );
}

function AppHeader({
  onSignOut,
  name,
  role,
}: {
  onSignOut: () => void;
  name?: string;
  role?: string;
}) {
  return (
    <header className="app-header">
      <span className="app-logo" aria-hidden="true">🧣</span>
      <span className="app-title">Blanket Run</span>

      {name && role && (
        <div className="app-header-right">
          <div className="app-user-pill">
            <span
              className={`app-role-dot app-role-dot--${role}`}
              aria-hidden="true"
            />
            <span>
              {name}
              <span
                style={{ opacity: .7, marginLeft: '4px', fontSize: 'var(--text-xs)' }}
              >
                · {ROLE_LABELS[role] ?? role}
              </span>
            </span>
          </div>
          <button className="app-signout" onClick={onSignOut} aria-label="Sign out">
            Sign out
          </button>
        </div>
      )}

      {!name && (
        <div className="app-header-right">
          <button className="app-signout" onClick={onSignOut} aria-label="Sign out">
            Sign out
          </button>
        </div>
      )}
    </header>
  );
}
