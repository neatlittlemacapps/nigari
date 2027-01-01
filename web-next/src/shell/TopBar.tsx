import type { ReactNode } from 'react';

// The bar at the top of a screen that is not a document (spec 034): the home
// screen, and a database, laid out as the page screen's top bar is, so the ☰
// or » at its start stays in one place from screen to screen.

/** `title`: the screen's heading, where nothing under the bar is. `path`: where
 *  the page is, in its place (spec 037, T005). `wide`: over a database, which
 *  takes the whole width. `end`: what the page's own buttons are. */
export function TopBar({ lead, title, path, wide = false, end }: { lead?: ReactNode; title?: string; path?: ReactNode; wide?: boolean; end?: ReactNode }) {
  return (
    <header className="sticky top-0 z-(--layer-sticky) border-b-(length:--border-width-hairline) border-border-default bg-surface-default">
      <div data-wide={wide || undefined} className="mx-auto flex h-comments-panel-top max-w-page-width items-center gap-200 px-300 data-wide:max-w-full">
        {lead}
        {path ?? <h1 className="mr-auto truncate font-mono text-lg font-button text-text-default">{title}</h1>}
        {end}
      </div>
    </header>
  );
}
