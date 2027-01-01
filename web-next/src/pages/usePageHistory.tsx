import { lazy, useState, type ReactNode } from 'react';
import { t } from '../i18n';
import { OnDemand } from '../ui/OnDemand';

// The way into a page's versions (spec 037, T018), for its own menu and a
// row's: one screen, loaded when it is first opened (FR-016).

const History = lazy(() => import('./History'));

type Opened = { page: { id: string; title: string }; returnTo: () => HTMLElement | null | undefined };

export type PageHistory = {
  /** `returnTo`: what the focus goes back to. */
  open: (page: Opened['page'], returnTo: Opened['returnTo']) => void;
  box: ReactNode;
};

/** `say`: where this screen says things; a `note` says that it was done. */
export function usePageHistory({ canEdit, say, onRestored }: { canEdit: boolean; say: (text: string, note?: boolean) => void; onRestored?: () => void }): PageHistory {
  const [opened, setOpened] = useState<Opened | null>(null);
  const close = () => setOpened(null);
  return {
    open: (page, returnTo) => setOpened({ page, returnTo }),
    box: opened && (
      <OnDemand
        onFailed={() => {
          close();
          say(t('The version history could not be loaded. Reload the page and try again.'));
          opened.returnTo()?.focus();
        }}
      >
        <History
          {...opened}
          canEdit={canEdit}
          onClose={close}
          onFailed={say}
          onRestored={() => {
            // Another page's may be open by now: on a slow line somebody
            // leaves, and opens the next, before the answer comes.
            setOpened((now) => (now === opened ? null : now));
            say(t('Version restored'), true);
            onRestored?.();
          }}
        />
      </OnDemand>
    ),
  };
}
