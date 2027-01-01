import type { ReactNode } from 'react';
import { t } from '../i18n';
import { follow, pagePath } from '../router';
import { Breadcrumbs } from '../ui/Breadcrumbs';
import { SymbolGlyph } from '../ui/SymbolGlyph';
import { usePageHost, type Placed } from './pageHost';

const glyph = (icon: string): ReactNode => (icon ? <SymbolGlyph value={icon} /> : undefined);

/** Where a page is, for its top bar (spec 037, T005): the pages above it, and
 *  its own icon and title as they are typed. */
export function PagePath({ page, title, icon }: { page: Placed; title: string; icon: string }) {
  const host = usePageHost();
  // As the list has it: it may have moved since it was read (code review).
  const above = host.above(host.listed(page.id) ?? page);
  return (
    <Breadcrumbs
      label={t('Path')}
      above={above.map((p) => ({ key: p.id, title: p.title || t('Untitled'), icon: glyph(p.icon), href: pagePath(p.id) }))}
      current={{ title: title || t('Untitled'), icon: glyph(icon) }}
      onOpen={follow}
    />
  );
}
