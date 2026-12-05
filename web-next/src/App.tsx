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

  if (me.setupRequired) return <p>{t('Set up this instance in the current version first.')}</p>;
  if (!me.authenticated || !me.user) return <SignIn onDone={async () => setMe(await api.me())} />;

  const signOut = async () => {
    await api.logout().catch(() => {});
    setMe(await api.me());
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
