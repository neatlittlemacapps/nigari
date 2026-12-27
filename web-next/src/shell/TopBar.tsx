import type { ReactNode } from 'react';

// The bar at the top of a screen that is not a page (spec 034): the home
// screen and the "later version" screen, laid out as the page screen's top
// bar is, so the ☰ or » at its start stays in one place from screen to screen.

/** `field`: the title as a field, while it is being typed. */
export function TopBar({ lead, title, field }: { lead?: ReactNode; title: string; field?: ReactNode }) {
  return (
    <header className="sticky top-0 z-(--layer-sticky) border-b-(length:--border-width-hairline) border-border-default bg-surface-default">
      <div className="mx-auto flex h-comments-panel-top max-w-page-width items-center gap-200 px-300">
        {lead}
        {field ?? <h1 className="mr-auto truncate font-mono text-lg font-button text-text-default">{title}</h1>}
      </div>
    </header>
  );
}
