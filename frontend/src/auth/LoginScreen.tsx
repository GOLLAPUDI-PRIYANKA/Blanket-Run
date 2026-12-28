import { useState } from 'react';
import { supabase } from '../lib/supabase';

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
      }
    } catch (err) {
      setError((err as Error).message ?? 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-screen">
      <div className="login-card">
        <h1 className="app-brand">🧣 Blanket Run</h1>
        <p className="app-tagline">Connecting volunteers, shelters, and collection points across Delhi.</p>

        {error && (
          <div className="banner banner--error" role="alert" style={{ marginBottom: 'var(--sp-4)' }}>
            <span className="banner-icon">❌</span>
            <span className="banner-body">{error}</span>
            <button className="banner-dismiss" onClick={() => setError(null)} aria-label="Dismiss">×</button>
          </div>
        )}
        {info && (
          <div className="banner banner--info" role="status" style={{ marginBottom: 'var(--sp-4)' }}>
            <span className="banner-icon">ℹ</span>
            <span className="banner-body">{info}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="form-stack" noValidate>
          <div className="field">
            <label htmlFor="login-email" className="field-label">Email</label>
            <input
              id="login-email"
              type="email" value={email}
              onChange={e => setEmail(e.target.value)}
              required autoComplete="email"
              placeholder="you@example.com"
              aria-required="true"
            />
          </div>
          <div className="field">
            <label htmlFor="login-password" className="field-label">Password</label>
            <input
              id="login-password"
              type="password" value={password}
              onChange={e => setPassword(e.target.value)}
              required
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              placeholder="••••••••"
              minLength={6}
              aria-required="true"
            />
          </div>

          <button
            type="submit"
            className={`btn btn--primary btn--lg btn--full${busy ? ' btn--loading' : ''}`}
            disabled={busy}
          >
            {!busy && (mode === 'signup' ? 'Create account' : 'Sign in')}
          </button>
        </form>

        <div className="login-divider">or</div>

        <p className="login-toggle">
          {mode === 'signin'
            ? <>No account?{' '}<button className="btn btn--link" onClick={() => setMode('signup')}>Sign up free</button></>
            : <>Already have an account?{' '}<button className="btn btn--link" onClick={() => setMode('signin')}>Sign in</button></>
          }
        </p>
      </div>
    </div>
  );
}
