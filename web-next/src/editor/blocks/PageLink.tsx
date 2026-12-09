import type { PlateElementProps } from 'platejs/react';
import type { TElement } from 'platejs';
import { t } from '../../i18n';
import { follow, pagePath } from '../../router';
import { SymbolGlyph } from '../../ui/IconPicker';
import { usePages } from './pageContext';

// A link to another page inside the text (spec 033, T053): an inline void
// element that stores the page's id and the title it had when it was linked
// (`pageId`, `label`, as web/'s pageLink does, so the server's Markdown and
// the old editor read it). It shows the page's CURRENT title and icon: a
// renamed page reads right everywhere it is linked. The stored label is the
// fallback until the list is in, and for a page the reader cannot see.

type PageLinkElement = TElement & { pageId?: string; label?: string };

export function PageLink({ attributes, children, element }: PlateElementProps) {
  const { pageId = '', label = '' } = element as PageLinkElement;
  const page = usePages()?.find((p) => p.id === pageId && !p.trashed);
  const title = page ? page.title || t('Untitled') : label || t('Untitled');
  return (
    <span {...attributes}>
      <a
        contentEditable={false}
        href={pagePath(pageId)}
        onClick={follow}
        className="inline-flex items-baseline gap-50 rounded-sm text-text-default focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus"
      >
        {/* The underline on the title alone: a parent's underline runs
            under the icon too, and a child cannot take it off. */}
        <span aria-hidden="true">
          <SymbolGlyph value={page?.icon || '📄'} />
        </span>
        <span className="underline decoration-border-strong hover:decoration-text-default">{title}</span>
      </a>
      {children}
    </span>
  );
}
