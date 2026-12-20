import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { ErrorBanner } from '../components/ErrorBanner';

export function LoginScreen() {
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode]         = useState<'signin' | 'signup'>('signin');
  const [busy, setBusy]         = useState(false);
  const [error, setError]       = useState<string | null>(null);
  const [info, setInfo]         = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null); setInfo(null);
    try {
      if (mode === 'signup') {
        const { error: err } = await supabase.auth.signUp({ email, password });
        if (err) throw err;
        setInfo('Check your email for a confirmation link, then sign in.');
        setMode('signin');
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) throw err;
        // onAuthStateChange in useAuth will handle the rest
      }
    } catch (err) {
      setError((err as Error).message ?? 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-screen">
      <div className="card login-card">
        <h1 className="app-brand">🧣 Blanket Run</h1>
        <p className="app-tagline">Connecting volunteers, shelters, and collection points across Delhi.</p>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        {info && <div className="banner banner--alert">{info}</div>}

        <form onSubmit={handleSubmit} className="login-form">
          <label>
            Email
            <input type="email" value={email} onChange={e => setEmail(e.target.value)}
              required autoComplete="email" placeholder="you@example.com" />
          </label>
          <label>
            Password
            <input type="password" value={password} onChange={e => setPassword(e.target.value)}
              required autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              placeholder="••••••••" minLength={6} />
          </label>
          <button className="btn btn--primary" type="submit" disabled={busy}>
            {busy ? (mode === 'signup' ? 'Creating account…' : 'Signing in…')
                  : (mode === 'signup' ? 'Create account' : 'Sign in')}
          </button>
        </form>

        <p className="login-toggle">
          {mode === 'signin'
            ? <>No account? <button className="btn btn--link" onClick={() => setMode('signup')}>Sign up</button></>
            : <>Already have an account? <button className="btn btn--link" onClick={() => setMode('signin')}>Sign in</button></>
          }
        </p>
      </div>
    </div>
  );
}
