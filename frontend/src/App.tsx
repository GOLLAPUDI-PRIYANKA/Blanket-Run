import './App.css';
import { supabase } from './lib/supabase';
import { useAuth } from './auth/useAuth';
import { LoginScreen } from './auth/LoginScreen';
import { RoleSelection } from './auth/RoleSelection';
import { VolunteerScreen } from './screens/VolunteerScreen';
import { ShelterScreen } from './screens/ShelterScreen';
import { CollectionPointScreen } from './screens/CollectionPointScreen';

export default function App() {
  const { user, profile, loading, reloadProfile } = useAuth();

  if (loading) return <div className="splash">Loading…</div>;
  if (!user)   return <LoginScreen />;
  if (!profile) return (
    <div className="app-shell">
      <Header onSignOut={() => supabase.auth.signOut()} />
      <main className="app-main">
        <RoleSelection user={user} onCreated={reloadProfile} />
      </main>
    </div>
  );

  return (
    <div className="app-shell">
      <Header onSignOut={() => supabase.auth.signOut()} name={profile.display_name} role={profile.role} />
      <main className="app-main">
        {profile.role === 'volunteer'         && <VolunteerScreen profile={profile} />}
        {profile.role === 'shelter'           && <ShelterScreen profile={profile} />}
        {profile.role === 'collection_point'  && <CollectionPointScreen profile={profile} />}
      </main>
    </div>
  );
}

function Header({ onSignOut, name, role }: { onSignOut: () => void; name?: string; role?: string }) {
  return (
    <header className="app-header">
      <span className="app-logo">🧣</span>
      <span className="app-title">Blanket Run</span>
      {name && <span className="app-user">{name} · {role?.replace('_', ' ')}</span>}
      <button className="btn btn--link app-signout" onClick={onSignOut}>Sign out</button>
    </header>
  );
}
