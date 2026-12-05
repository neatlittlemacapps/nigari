import { useRef, useState, type FormEvent } from 'react';
import { api, ApiError, type Me } from './api';
import { t } from './i18n';

// The step-1 shell of spec 031: it proves that the second frontend is served,
// built and signed in to on a test instance, and nothing more. From step 2
// (#1208) on, the interface is built here on the new design system and this
// file is replaced. No styles beyond the browser's own (color-scheme in
// index.html gives light and dark).

declare const __NIGARI_VERSION__: string;

export function App({ initial }: { initial: Me }) {
  const [me, setMe] = useState(initial);
  const [error, setError] = useState('');

  // Who is signed in, read again after signing in or out. A failure is shown,
  // not swallowed: the screen would otherwise keep saying the old state.
  const refresh = async () => {
    try {
      setMe(await api.me());
      setError('');
    } catch {
      setError(t('Something went wrong. Try again.'));
    }
  };

  // With NIGARI_NEXT=1 the current frontend, and its setup screen, cannot be
  // reached on this address, so the sentence says how to get to it.
  if (me.setupRequired) return <p>{t('This instance is not set up yet. Start it without NIGARI_NEXT, set it up, then start it with the setting again.')}</p>;
  if (!me.authenticated || !me.user) return <SignIn onDone={refresh} />;

  const signOut = async () => {
    try {
      await api.logout();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Something went wrong. Try again.'));
      return;
    }
    await refresh();
  };
  return (
    <main>
      <h1>{t('New version')}</h1>
      <p>{t('Signed in as {name}', { name: me.user.name || me.user.email })}</p>
      {/* The server's release and this build's: equal after any normal build. */}
      <p>{t('Version {version}', { version: me.version || __NIGARI_VERSION__ })}</p>
      <button type="button" onClick={signOut}>
        {t('Sign out')}
      </button>
      {error && <p role="alert">{error}</p>}
    </main>
  );
}

function SignIn({ onDone }: { onDone: () => Promise<void> }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [needCode, setNeedCode] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const codeField = useRef<HTMLInputElement>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.login(email, password, needCode ? code : undefined);
      await onDone();
    } catch (err) {
      // The code, not the sentence, decides: the sentence is translated.
      if (err instanceof ApiError && err.code === '2fa_required') {
        setNeedCode(true);
        setTimeout(() => codeField.current?.focus());
      }
      setError(err instanceof Error ? err.message : t('Something went wrong. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main>
      <h1>{t('New version')}</h1>
      <form onSubmit={submit}>
        <p>
          <label>
            {t('Email')}{' '}
            <input type="email" autoComplete="username" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
        </p>
        <p>
          <label>
            {t('Password')}{' '}
            <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
        </p>
        {needCode && (
          <p>
            <label>
              {t('2FA code (6 digits)')}{' '}
              <input ref={codeField} inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />
            </label>
          </p>
        )}
        <button type="submit" disabled={busy}>
          {t('Sign in')}
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
    </main>
  );
}
