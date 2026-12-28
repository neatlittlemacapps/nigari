import { useRef, type ReactNode } from 'react';
import { useDatabaseHost, type DatabaseHost } from '../database/host';
import { t } from '../i18n';
import { closePeek, navigate, pagePath, useNarrow, usePeek } from '../router';
import { Peek } from '../ui/Peek';
import { PageScreen } from './PageScreen';

// The row the address names, beside or over what it was opened from (spec 035,
// T023, T024): a database, or a document with one in it. A filter that hides
// the row leaves it open. Drawn by the screen, never inside a document's
// editor: the row's page has an editor of its own.

export type RowPeekProps = {
  /** The page it was opened from. */
  page: string;
  /** The row's properties, where the table has what they need already;
   *  undefined for a row it knows nothing about. */
  properties?: (...row: Parameters<DatabaseHost['properties']>) => ReactNode | undefined;
};

export default function RowPeek({ page: from, properties }: RowPeekProps) {
  const host = useDatabaseHost();
  const narrow = useNarrow();
  const peek = usePeek();
  const last = useRef(peek?.id);
  if (peek) last.current = peek.id;
  if (!peek) return null;
  return (
    <Peek
      form={narrow ? 'full' : peek.mode}
      label={t('Page preview')}
      shows={peek.id}
      onClose={closePeek}
      returnTo={() => {
        // Closed because another page opened: the focus is that page's.
        if (location.pathname !== pagePath(from)) return null;
        // The row, or, when a filter took it away, the table.
        const row = CSS.escape(last.current ?? '');
        const box = host.peekFrom.current?.isConnected ? host.peekFrom.current : document.querySelector('main');
        const link = box?.querySelector<HTMLElement>(`[data-row="${row}"] a, [data-row$="/${row}"] a`);
        return link?.closest<HTMLElement>('[data-line]') ?? link ?? box?.querySelector<HTMLElement>('table [data-line][tabindex="0"], button') ?? null;
      }}
    >
      <PageScreen
        key={peek.id}
        id={peek.id}
        me={host.me}
        commenting={host.commenting === peek.id}
        onCommenting={host.onCommenting}
        peek={{ onClose: closePeek, onOpenFull: () => navigate(pagePath(peek.id)), wide: !narrow && peek.mode === 'center' }}
        properties={(...row) => properties?.(...row) ?? host.properties(...row)}
      />
    </Peek>
  );
}
