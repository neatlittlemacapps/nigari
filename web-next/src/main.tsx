import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { api, type Me } from './api';
import { pickLanguage, t, loadLanguage } from './i18n';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './styles.css';

// No service worker is registered here on purpose: public/sw.js only removes
// the current frontend's worker from a browser that switches (spec 031, R3).

// The theme the person chose in the current frontend on this browser (spec
// 032, R3): the same key and values web/src/App.tsx writes. Only 'light' and
// 'dark' set it; 'auto' or nothing leaves <html> without data-theme, and
// tokens.css then follows the system. Read once, before the first paint, and
// never written: the control to change it comes with the screens (#1211).
// A browser that refuses storage throws here; the theme is then the system's,
// rather than no page at all.
let savedTheme: string | null = null;
try {
  savedTheme = localStorage.getItem('nigari-theme');
} catch {
  /* storage blocked: follow the system */
}
if (savedTheme === 'light' || savedTheme === 'dark') document.documentElement.dataset.theme = savedTheme;

const root = createRoot(document.getElementById('root')!);

async function start() {
  let me: Me;
  try {
    me = await api.me();
  } catch {
    await loadLanguage(pickLanguage());
    root.render(<p role="alert">{t('Something went wrong. Try again.')}</p>);
    return;
  }
  await loadLanguage(pickLanguage(me.prefs?.language));
  root.render(
    <StrictMode>
      <App initial={me} />
    </StrictMode>,
  );
}

start();
