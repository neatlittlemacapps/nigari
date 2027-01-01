import { lazy, useState, type ReactNode } from 'react';
import { t } from '../i18n';
import { OnDemand } from '../ui/OnDemand';

// The way into how a page is shared (spec 037, T022), from its top bar, its
// own menu and a row's: one panel, loaded when it is first opened (FR-016).

const Share = lazy(() => import('./Share'));

type Opened = { page: { id: string }; shared?: boolean; from: { current: HTMLElement }; open: boolean };

export type PageShare = {
  /** `at`: what the panel hangs under, and the focus goes back to. `shared`:
   *  whether it is, where that is known; the server is asked either way. */
  open: (page: Opened['page'], at: HTMLElement, shared?: boolean) => void;
  /** The page it is open for. */
  for: string | undefined;
  box: ReactNode;
};

/** `say`: where this screen says what went wrong once the panel is closed. */
export function usePageShare({ canEdit, say }: { canEdit: boolean; say: (text: string) => void }): PageShare {
  const [opened, setOpened] = useState<Opened | null>(null);
  return {
    open: (page, at, shared) => setOpened({ page, shared, from: { current: at }, open: true }),
    for: opened?.open ? opened.page.id : undefined,
    box: opened && (
      <OnDemand
        onFailed={() => {
          setOpened(null);
          say(t('Sharing could not be loaded. Reload the page and try again.'));
          opened.from.current.focus();
        }}
      >
        <Share
          key={opened.page.id}
          {...opened}
          canEdit={canEdit}
          onClose={() => setOpened((now) => now && { ...now, open: false })}
          onClosed={() => setOpened((now) => (now?.open ? now : null))}
          say={say}
        />
      </OnDemand>
    ),
  };
}
