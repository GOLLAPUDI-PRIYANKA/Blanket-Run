import { useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { UserProfile } from '../lib/database.types';

export interface AuthState {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  reloadProfile: () => void;
}

export function useAuth(): AuthState {
  const [user, setUser]       = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [rev, setRev]         = useState(0);

  useEffect(() => {
    let alive = true;

    async function init() {
      const { data: { session } } = await supabase.auth.getSession();
      const u = session?.user ?? null;
      if (alive) setUser(u);
      if (u) {
        const { data } = await supabase
          .from('user_profiles')
          .select('*')
          .eq('user_id', u.id)
          .maybeSingle();
        if (alive) setProfile(data ?? null);
      }
      if (alive) setLoading(false);
    }

    void init();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const u = session?.user ?? null;
      setUser(u);
      if (!u) { setProfile(null); setLoading(false); }
      else setRev(r => r + 1);  // trigger profile re-fetch
    });

    return () => { alive = false; subscription.unsubscribe(); };
  }, []);

  // Re-fetch profile when rev changes (after sign-in or profile creation)
  useEffect(() => {
    if (!user) return;
    let alive = true;
    supabase.from('user_profiles').select('*').eq('user_id', user.id).maybeSingle()
      .then(({ data }) => { if (alive) { setProfile(data ?? null); setLoading(false); } });
    return () => { alive = false; };
  }, [user, rev]);

  return { user, profile, loading, reloadProfile: () => setRev(r => r + 1) };
}
