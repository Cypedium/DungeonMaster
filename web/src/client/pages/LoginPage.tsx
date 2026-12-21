import { useState, type FormEvent } from 'react';
import { ErrorBanner } from '../components/common';
import { sv } from '../i18n/sv';
import { api } from '../services';

/** Shown instead of the current page when the server asks for the access token. */
export function LoginPage() {
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.login(token.trim());
      // Reload so every page fetches its data again with the new session cookie.
      window.location.reload();
    } catch (loginError) {
      setError(loginError);
      setBusy(false);
    }
  }

  return (
    <div className="page narrow-page">
      <h1>{sv.login.title}</h1>
      <section className="card">
        <p>{sv.login.intro}</p>
        <form onSubmit={submit}>
          <label className="field">
            <span className="field-label">{sv.login.tokenLabel}</span>
            <input
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              required
            />
            <span className="field-hint">{sv.login.tokenHint}</span>
          </label>
          {Boolean(error) && <ErrorBanner error={error} />}
          <button type="submit" className="btn btn-primary" disabled={busy || token.trim() === ''}>
            {busy ? sv.login.submitting : sv.login.submit}
          </button>
        </form>
      </section>
    </div>
  );
}
