import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { api, type Me } from './api';
import { pickLanguage, t, loadLanguage } from './i18n';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './styles.css';
import { applyTheme, themeChoice } from './theme';

// No service worker is registered here on purpose: public/sw.js only removes
// the current frontend's worker from a browser that switches (spec 031, R3).

// The theme the person chose, in this frontend or the current one (theme.ts),
// put on the page before the first paint.
applyTheme(themeChoice());

const root = createRoot(document.getElementById('root')!);
const draw = (screen: ReactNode) => root.render(<StrictMode>{screen}</StrictMode>);
const unloaded = () => root.render(<p role="alert">{t('Something went wrong. Try again.')}</p>);

// A shared form (spec 036, R8) is for anyone with its link: answered before
// anybody is asked who they are, and without the app, which a visitor never
// loads. The address is web/'s and the server's.
async function startForm(token: string) {
  const [{ default: PublicForm }] = await Promise.all([import('./forms/PublicForm'), loadLanguage(pickLanguage())]);
  draw(<PublicForm token={token} />);
}

async function start() {
  // Beside the question who this is, not after it.
  const app = import('./App');
  // Its failure is told below, where it is waited for.
  app.catch(() => {});
  let me: Me;
  try {
    me = await api.me();
  } catch {
    await loadLanguage(pickLanguage());
    return unloaded();
  }
  await loadLanguage(pickLanguage(me.prefs?.language));
  const { App } = await app;
  draw(<App initial={me} />);
}

const form = /^\/form\/([a-f0-9]+)\/?$/.exec(location.pathname);
(form ? startForm(form[1]) : start()).catch(unloaded);
