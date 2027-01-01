import { lazy, useEffect, useRef, useState } from 'react';
import { pageMenuSections, type PageAction } from '../actions/page';
import type { PageMeta } from '../api';
import { useMenu } from '../database/useMenu';
import * as I from '../editor/icons';
import { t } from '../i18n';
import { usePhone, useTouch } from '../router';
import { Button } from '../ui/Button';
import { OnDemand } from '../ui/OnDemand';
import { usePageHost } from './pageHost';
import { usePageHistory } from './usePageHistory';
import { usePageShare } from './usePageShare';
import type { PageHead } from './usePageHead';
import type { PageSettings } from './usePageSettings';

// The end of a page's top bar (spec 037, T009, T010), as web/ has it:
// favourite, private, shared to the web, and the ⋯ that holds everything else
// this page can do, drawn from actions/page.ts. On a phone the three step into
// the ⋯, where their
// labels say what they do. The same on a document, a database and a row, on a
// screen of its own and beside another.
//
// The menu is the sidebar's (shell/menus.tsx), loaded when it first opens.

const PageMenu = lazy(() => import('../shell/menus').then((m) => ({ default: m.PageMenu })));

export type PageActionsProps = {
  page: PageMeta;
  title: string;
  canEdit: boolean;
  head: PageHead;
  settings: PageSettings;
  /** Opens the comments; not given where there are none. */
  onComments?: () => void;
  /** It went to the trash. */
  onTrashed?: () => void;
};

export function PageActions({ page, title, canEdit, head, settings, onComments, onTrashed }: PageActionsProps) {
  const host = usePageHost();
  const touch = useTouch();
  const narrow = usePhone();
  const favourite = host.favorites.includes(page.id);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useMenu<true>();
  const [used, setUsed] = useState(false);
  // Still on the screen: a row opened beside the table while this one was on
  // its way to the trash is not the one to close (code review).
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  const history = usePageHistory({ canEdit, say: head.say });
  const share = usePageShare({ canEdit, say: head.say });
  const globe = useRef<HTMLButtonElement>(null);
  const openShare = (at: HTMLElement | null) => at && share.open({ id: page.id }, at, settings.shared);
  const size = touch ? 'finger' : 'sm';
  const mayHide = canEdit && host.mayHide(page);
  const sections = pageMenuSections({ place: 'page', canWrite: canEdit, mayHide, topLevel: !page.parentId, collection: page.type === 'collection', narrow, comments: !!onComments });

  const does: Partial<Record<PageAction['id'], () => void>> = {
    // Once the menu is gone: until then it holds the focus, which the field
    // it opens takes. Where the description is taken away, the ⋯ has it again.
    description: () => (head.description || head.describing ? head.describe(false) : menu.close(() => head.describe(true))),
    comments: () => menu.close(onComments),
    versionHistory: () => menu.close(() => history.open({ id: page.id, title }, () => button.current)),
    favourite: () => host.onFavourite(page.id, head.say),
    visibility: settings.togglePrivate,
    shareToWeb: () => menu.close(() => openShare(button.current)),
    fullWidth: settings.toggleFullWidth,
    // As the list has it: it may have moved since it was read.
    trash: () => void host.onTrash(host.listed(page.id) ?? page, head.say).then((went) => went && here.current && onTrashed?.()),
  };

  return (
    <span className="flex shrink-0 items-center gap-50">
      {!narrow && (
        <>
          {/* Their names stay as they are: a name that changed with the state,
              beside aria-pressed, says it twice (web/'s review). */}
          <Button emphasis="low" size={size} pressed={favourite} icon={<I.StarIcon filled={favourite} />} label={t('Favourite')} onClick={does.favourite} />
          {mayHide && <Button emphasis="low" size={size} pressed={settings.private} icon={settings.private ? <I.LockIcon /> : <I.OpenLockIcon />} label={t('Private')} onClick={does.visibility} />}
          {/* Opens a panel, so nothing that is on or off: a live link shows in
              the accent, and in its name. */}
          <Button
            ref={globe}
            emphasis="low"
            tone={settings.shared ? 'primary' : 'neutral'}
            size={size}
            icon={<I.ShareIcon />}
            label={settings.shared ? t('Shared') : t('Share to web (read-only link)')}
            aria-haspopup="dialog"
            aria-expanded={share.for === page.id}
            onClick={() => openShare(globe.current)}
          />
        </>
      )}
      {/* A reader of a database has nothing in it. */}
      {sections.length > 0 && (
        <Button
          ref={button}
          emphasis="low"
          size={size}
          icon={<I.MoreIcon />}
          label={t('More actions')}
          aria-haspopup="menu"
          aria-expanded={menu.menu.open}
          onClick={() => {
            setUsed(true);
            if (button.current) menu.show(true, button.current);
          }}
        />
      )}
      {used && (
        <OnDemand
          onFailed={() => {
            menu.close();
            // Unmounted, so the next press tries again and says so again.
            setUsed(false);
            head.say(t('The menu could not be loaded. Reload the page and try again.'));
          }}
        >
          <PageMenu
            {...menu.menu}
            onClose={(by) => menu.menu.onClose(by ?? 'other')}
            sheet={touch}
            label={t('More actions')}
            title={touch ? title || t('Untitled') : undefined}
            sections={sections}
            is={{ favourite, private: settings.private, shared: settings.shared, fullWidth: settings.fullWidth, described: !!head.description || head.describing }}
            onRun={(id) => does[id]?.()}
          />
        </OnDemand>
      )}
      {history.box}
      {share.box}
    </span>
  );
}
