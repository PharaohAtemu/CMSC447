import { useEffect, useRef, useState } from 'react';
import { login } from './auth.js';

function Icon({ name, size = 20 }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
  if (name === 'eye') return <svg {...common}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>;
  if (name === 'eye-off') return <svg {...common}><path d="M3 3l18 18M10.6 5.2A11.1 11.1 0 0 1 12 5c6.5 0 10 7 10 7a15.2 15.2 0 0 1-3.1 4.1M6.1 6.1C3.5 8.2 2 12 2 12s3.5 7 10 7c1.3 0 2.5-.3 3.5-.7"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>;
  if (name === 'lock') return <svg {...common}><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>;
  if (name === 'arrow') return <svg {...common}><path d="M4 12h16m-6-6 6 6-6 6"/></svg>;
  if (name === 'shield') return <svg {...common}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/></svg>;
  return null;
}

export default function App() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [signedIn, setSignedIn] = useState(false);
  const controllerRef = useRef(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (!username.trim() || !password) {
      setError('Enter both your username and password.');
      return;
    }
    const controller = new AbortController();
    controllerRef.current = controller;
    setBusy(true);
    try {
      const token = await login(username.trim(), password, controller.signal);
      // Session-only storage for this starter. Production auth should be reviewed
      // with the team (prefer secure HttpOnly cookies where supported).
      sessionStorage.setItem('stormwater_access_token', token);
      setPassword('');
      setSignedIn(true);
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.message || 'Unable to sign in.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function signOut() {
    sessionStorage.removeItem('stormwater_access_token');
    setSignedIn(false);
    setUsername('');
    setPassword('');
    setError('');
  }

  return (
    <main className="page">
      <section className="info-panel" aria-label="About UMBC Stormwater Management">
        <div className="brand"><div className="brand-symbol">U</div><div><span className="brand-name">UMBC</span><span className="brand-sub">FACILITIES MANAGEMENT</span></div></div>
        <div className="hero-copy"><div className="eyebrow"><span className="eyebrow-dot"/> FIELD OPERATIONS PORTAL</div><h1>Smarter stormwater management starts here.</h1><p>One secure place to access campus stormwater facilities, inspections, and maintenance workflows.</p><div className="feature"><div className="feature-icon"><Icon name="shield" size={22}/></div><div><strong>Built for the field</strong><span>Designed for facility teams working across campus.</span></div></div></div>
        <div className="info-footer">UMBC • Stormwater Facility Management</div>
        <div className="decor decor-one" aria-hidden="true"/><div className="decor decor-two" aria-hidden="true"/>
      </section>
      <section className="form-panel">
        <div className="mobile-brand">UMBC <span> / Facilities Management</span></div>
        <div className="login-card">
          {signedIn ? (
            <div className="success-state" role="status"><div className="success-icon"><Icon name="shield" size={30}/></div><div className="welcome-kicker">AUTHENTICATION SUCCESSFUL</div><h2>You're signed in</h2><p>Welcome, <strong>{username}</strong>. Your account was authenticated by the backend.</p><div className="notice">This login-only starter does not include the dashboard yet. The next step is to connect successful login to your team's protected React route.</div><button className="primary-button" onClick={signOut}>Sign out <Icon name="arrow" size={19}/></button></div>
          ) : (
            <>
              <div className="form-kicker">WELCOME BACK</div><h2>Sign in to your account</h2><p className="form-description">Enter your credentials to access the Stormwater Management portal.</p>
              <form onSubmit={handleSubmit} noValidate>
                <label htmlFor="username">Username</label>
                <input id="username" name="username" autoComplete="username" inputMode="text" placeholder="Enter your username" value={username} onChange={(event) => { setUsername(event.target.value); if (error) setError(''); }} disabled={busy} required />
                <div className="password-header"><label htmlFor="password">Password</label></div>
                <div className="password-field"><input id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(event) => { setPassword(event.target.value); if (error) setError(''); }} disabled={busy} required /><button type="button" className="visibility-button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}><Icon name={showPassword ? 'eye-off' : 'eye'} /></button></div>
                {error && <div className="error-box" role="alert">{error}</div>}
                <button className="primary-button" type="submit" disabled={busy}>{busy ? <><span className="spinner" aria-hidden="true"/> Signing in...</> : <>Sign in <Icon name="arrow" size={19}/></>}</button>
              </form>
              <div className="security-note"><Icon name="lock" size={16}/> Authorized UMBC Facilities Management personnel only.</div>
            </>
          )}
        </div>
        <div className="form-footer">© {new Date().getFullYear()} UMBC Stormwater Facility Management</div>
      </section>
    </main>
  );
}
