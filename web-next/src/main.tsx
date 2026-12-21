import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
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
