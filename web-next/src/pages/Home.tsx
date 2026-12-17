import type { ReactNode } from 'react';
import { pagePath, follow } from '../router';
import { t } from '../i18n';
import type { PageMeta } from '../api';
import { Button } from '../ui/Button';
import { TopBar } from '../shell/TopBar';
import { NewPageIcon } from '../shell/icons';

// The home screen (spec 034, T011, R7). "/" opens the last page opened when
// the app starts, and this screen when there is none; after that, "/" and a
// workspace with no page opened yet land here. New page, and the pages of
// this workspace opened lately, newest first.

export function Home({ recent, onNewPage, lead }: { recent: PageMeta[]; onNewPage: () => void; lead?: ReactNode }) {
  return (
    <>
      <TopBar lead={lead} title={t('Home')} />
      <main className="mx-auto flex max-w-page-width flex-col gap-400 px-400 py-600">
        <div>
          <Button emphasis="high" icon={<NewPageIcon />} onClick={onNewPage}>
            {t('New page')}
          </Button>
        </div>
        {recent.length > 0 && (
          <section className="flex flex-col gap-100">
            <h2 className="m-0 font-mono text-xs tracking-label text-text-muted uppercase">{t('Recently opened')}</h2>
            <ul className="m-0 flex list-none flex-col p-0">
              {recent.map((p) => (
                <li key={p.id}>
                  <a
                    href={pagePath(p.id)}
                    onClick={follow}
                    className="flex rounded-sm px-150 py-150 text-text-default hover:bg-hover focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus focus-visible:outline-offset-(length:--focus-offset)"
                  >
                    <span className="truncate">{p.title || t('Untitled')}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </>
  );
}
