import { useRef, useState, type FormEvent } from 'react';
import { forgetPages } from './editor/blocks/pageContext';
import { api, ApiError, type Me } from './api';
import { loadLanguage, pickLanguage, t } from './i18n';
import { Page } from './ui/Page';
import { Field } from './ui/Field';
import { Button } from './ui/Button';
import { Alert } from './ui/Alert';
import { Shell } from './shell/Shell';

// The new frontend's shell (spec 031), drawn from its design system since
// spec 032: sign in, who is signed in, the release, sign out. Since spec 033
// it opens pages, and since spec 034 a signed-in person is in the shell: the
// sidebar and the screen the address names (shell/Shell.tsx). Every control
// is a component from ./ui, every class a token; the rest of the interface
// comes in later steps (#1211).

declare const __NIGARI_VERSION__: string;

export function App({ initial }: { initial: Me }) {
  const [me, setMe] = useState(initial);
  const [error, setError] = useState('');
  // The language the shell is drawn in, and the language change's order
  // (changeLanguage, below).
  const [shown, setShown] = useState(() => document.documentElement.lang);
  const [refocus, setRefocus] = useState(false);
  const queue = useRef(Promise.resolve());
  const latest = useRef(0);
  // A language saved but not yet drawn: an overtaken change leaves it to the
  // newest, which draws it even if its own save fails (code review).
  const unshown = useRef<string | null>(null);
  // Bumped on sign-out: a queued change belongs to the session it was made in.
  const session = useRef(0);

  // Who is signed in, read again after signing in or out. A failure is shown,
  // not swallowed: the screen would otherwise keep saying the old state.
  const refresh = async () => {
    // The editor's cached page list was the last person's: dropped, so the
    // next one's blocks and menus never show it (review of slice 3).
    forgetPages();
    try {
      setMe(await api.me());
      setError('');
    } catch {
      setError(t('Something went wrong. Try again.'));
    }
  };

  // With NIGARI_NEXT=1 the current frontend, and its setup screen, cannot be
  // reached on this address, so the sentence says how to get to it.
  if (me.setupRequired) {
    return (
      <Page heading={t('New version')}>
        <p>{t('This instance is not set up yet. Start it without NIGARI_NEXT, set it up, then start it with the setting again.')}</p>
      </Page>
    );
  }
  if (!me.authenticated || !me.user) return <SignIn onDone={refresh} />;

  const signOut = async () => {
    // A language change still queued stops: it was the last account's.
    session.current++;
    unshown.current = null;
    setRefocus(false);
    try {
      await api.logout();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Something went wrong. Try again.'));
      return;
    }
    await refresh();
  };
  // The language chosen in the user menu (US6): the account's preference,
  // the one web/ reads too. The whole set goes back, read fresh, as a PUT
  // replaces it (region, time zone and clock stay as they were).
  //
  // The shell is then drawn anew in the new language, as web/ remounts its
  // whole tree on this save: a string kept in a memo or a state would
  // otherwise stay in the old one. The page's text is saved as it is typed,
  // so nothing is lost but what the screen held (an open panel, a draft
  // comment); the menu is where the person is when they choose.
  //
  // One change at a time, in the order chosen, so the account ends on the
  // last choice; a change overtaken by a newer one only saves (code review).
  const changeLanguage = (language: string) => {
    const mine = ++latest.current;
    const made = session.current;
    // Gone once the person signed out; else the newest choice.
    const ended = () => made !== session.current;
    const current = () => !ended() && mine === latest.current;
    queue.current = queue.current.then(async () => {
      // An overtaken choice still saves, so the newest lands last.
      if (ended()) return;
      try {
        const fresh = await api.me();
        if (ended() || !fresh.authenticated) return;
        const prefs = await api.putPrefs({ ...fresh.prefs, language });
        if (ended()) return;
        // Ticked in the menu as saved, whatever follows.
        setMe({ ...fresh, prefs });
        setError('');
        unshown.current = prefs.language ?? '';
      } catch (err) {
        if (ended()) return;
        setError(err instanceof Error ? err.message : t('Something went wrong. Try again.'));
        // The newest failed: an earlier one it overtook may still be saved
        // and not drawn; it is drawn below.
        if (!current() || unshown.current === null) return;
      }
      if (!current()) return;
      const lang = unshown.current ?? '';
      unshown.current = null;
      try {
        await loadLanguage(pickLanguage(lang));
      } catch {
        // Its catalogue did not arrive (offline, or a release since).
        setError(t('The language is saved. Reload the page to see it.'));
        return;
      }
      if (!current()) return;
      setRefocus(true);
      setShown(document.documentElement.lang);
    });
  };
  // A refused sign-out or language change is said over the screen, by the shell.
  return (
    <Shell
      key={shown}
      me={me.user}
      version={me.version || __NIGARI_VERSION__}
      language={me.prefs?.language ?? ''}
      onLanguage={changeLanguage}
      focusAccount={refocus}
      onSignOut={signOut}
      notice={error}
    />
  );
}

// Which field a refused sign-in is about (research R5). The code decides, not
// the sentence, which is translated. Anything not about a field (a disabled
// account, too many attempts, no answer) is said for the whole form.
type Refusal = { field: 'password' | 'code' | null; message: string };

function refusal(err: unknown): Refusal {
  const message = err instanceof Error ? err.message : t('Something went wrong. Try again.');
  if (err instanceof ApiError) {
    if (err.code === 'bad_credentials') return { field: 'password', message };
    if (err.code === '2fa_required' || err.code === '2fa_invalid') return { field: 'code', message };
  }
  return { field: null, message };
}

function SignIn({ onDone }: { onDone: () => Promise<void> }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [needCode, setNeedCode] = useState(false);
  const [refused, setRefused] = useState<Refusal | null>(null);
  const [busy, setBusy] = useState(false);
  const codeField = useRef<HTMLInputElement>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setRefused(null);
    try {
      await api.login(email, password, needCode ? code : undefined);
      await onDone();
    } catch (err) {
      if (err instanceof ApiError && err.code === '2fa_required') {
        setNeedCode(true);
        setTimeout(() => codeField.current?.focus());
      }
      setRefused(refusal(err));
    } finally {
      setBusy(false);
    }
  };
  // Typing in a field takes away the mark that field carries (research R5):
  // the message was about what was there. A wrong password marks the email
  // too, so either clears it; the code's mark stays until the code changes,
  // and a form-level message until the next try.
  const typed = (set: (v: string) => void, field: 'password' | 'code') => (e: { target: { value: string } }) => {
    set(e.target.value);
    setRefused((r) => (r?.field === field ? null : r));
  };

  const on = (field: Refusal['field']) => (refused?.field === field ? refused.message : undefined);
  return (
    <Page heading={t('New version')}>
      <form onSubmit={submit} className="flex flex-col gap-300">
        <Field
          name="email"
          label={t('Email')}
          type="email"
          autoComplete="username"
          autoFocus
          required
          value={email}
          onChange={typed(setEmail, 'password')}
          errorFrom={refused?.field === 'password' ? 'password' : undefined}
        />
        <Field
          name="password"
          label={t('Password')}
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={typed(setPassword, 'password')}
          error={on('password')}
        />
        {needCode && (
          <Field
            ref={codeField}
            name="code"
            label={t('2FA code (6 digits)')}
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={typed(setCode, 'code')}
            error={on('code')}
          />
        )}
        {refused && refused.field === null && <Alert>{refused.message}</Alert>}
        <div>
          <Button type="submit" emphasis="high" disabled={busy}>
            {t('Sign in')}
          </Button>
        </div>
      </form>
    </Page>
  );
}
