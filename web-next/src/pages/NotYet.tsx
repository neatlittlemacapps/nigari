import type { ReactNode } from 'react';
import { t } from '../i18n';
import { TopBar } from '../shell/TopBar';

// A screen the new frontend does not have yet (spec 034, T012, FR-010; C6):
// a database, until group 3 of #1211 builds it. Its title and a sentence
// saying so, rather than an error or a blank page, inside the shell so the
// sidebar still leads everywhere else.

export function NotYet({ title, lead }: { title: string; lead?: ReactNode }) {
  return (
    <>
      <TopBar lead={lead} title={title || t('Untitled')} />
      <main className="mx-auto flex max-w-page-width flex-col gap-300 px-400 py-600">
        <p className="m-0 text-md text-text-muted">{t('This opens in a later version of the new frontend.')}</p>
      </main>
    </>
  );
}
