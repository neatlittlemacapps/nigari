import type { PlateElementProps } from 'platejs/react';
import { t } from '../../i18n';
import { follow, pagePath } from '../../router';
import { SymbolGlyph } from '../../ui/IconPicker';
import { usePageId, usePages } from './pageContext';

// The page's sub-pages (spec 033, T048): the pages under this one, by their
// current title and icon, in their order, from the page list the server
// already gives (no route of its own). A void block that stores nothing but
// its type (data-model.md): renaming a sub-page changes what it shows.

export function Subpages({ attributes, children }: PlateElementProps) {
  const pageId = usePageId();
  const pages = usePages();
  const subs = (pages ?? [])
    .filter((p) => p.parentId === pageId && !p.trashed && !p.isTemplate)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  return (
    <div {...attributes} className="my-150">
      <nav contentEditable={false} aria-label={t('Sub-pages')} className="flex select-none flex-col">
        {pages && subs.length === 0 && <span className="text-sm text-text-muted">{t('No sub-pages yet.')}</span>}
        {subs.map((p) => (
          <a
            key={p.id}
            href={pagePath(p.id)}
            onClick={follow}
            className="flex w-fit items-center gap-150 rounded-sm py-50 text-md text-text-default focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus"
          >
            <span aria-hidden="true" className="flex size-button-height-xs items-center justify-center">
              <SymbolGlyph value={p.icon || '📄'} />
            </span>
            <span className="underline decoration-border-strong hover:decoration-text-default">{p.title || t('Untitled')}</span>
          </a>
        ))}
      </nav>
      {children}
    </div>
  );
}
