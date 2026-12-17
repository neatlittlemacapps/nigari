import type { Workspace } from '../api';
import { t } from '../i18n';
import { Fragment } from 'react';
import { Menu, MenuItem, MenuSeparator } from '../ui/Menu';
import { MenuIcon } from '../editor/menuIcons';
import type { PageAction } from '../actions/page';
import { WorkspaceMark } from './WorkspaceMark';
import { SignOutIcon } from './icons';

// The sidebar's menus (spec 034): the workspaces, the person's, and a
// page's (slice 3, from actions/page.ts). A
// chunk of their own, loaded the first time one opens: a menu brings Base UI's
// floating layer, which the first load of a page does not need (the bundle's
// cap, SC-005).

type Common = {
  open: boolean;
  onClose: () => void;
  /** Focus back on the row that opened it. */
  onClosed: () => void;
  anchor: () => DOMRect | null;
  sheet: boolean;
};

export function WorkspaceMenu({ workspaces, current, onPick, ...m }: Common & { workspaces: Workspace[]; current: string; onPick: (id: string) => void }) {
  return (
    <Menu open={m.open} sheet={m.sheet} label={t('Workspaces')} backLabel={t('Back')} anchor={m.anchor} onClose={m.onClose} onClosed={m.onClosed}>
      {workspaces.map((w) => (
        <MenuItem
          key={w.id}
          icon={<WorkspaceMark ws={w} />}
          label={w.name}
          checked={w.id === current}
          onClick={() => {
            m.onClose();
            onPick(w.id);
          }}
        />
      ))}
    </Menu>
  );
}

/** Headed by who is signed in and the release, the line the page list's
 *  foot carried; Sign out (slice 6 adds theme, language and Notes mode). */
export function PersonMenu({ name, version, onSignOut, ...m }: Common & { name: string; version: string; onSignOut: () => void }) {
  return (
    <Menu
      open={m.open}
      sheet={m.sheet}
      label={t('Account')}
      title={`${t('Signed in as {name}', { name })} · ${t('Version {version}', { version })}`}
      backLabel={t('Back')}
      anchor={m.anchor}
      onClose={m.onClose}
      onClosed={m.onClosed}
    >
      <MenuItem
        icon={<SignOutIcon />}
        label={t('Sign out')}
        onClick={() => {
          // Closed first: a refusal is said on the screen, which the open
          // menu would cover (code review).
          m.onClose();
          onSignOut();
        }}
      />
    </Menu>
  );
}

const PAGE_LABELS: Record<Exclude<PageAction['id'], 'favourite'>, () => string> = {
  addInside: () => t('Add a page inside'),
  openInNewTab: () => t('Open in new tab'),
  rename: () => t('Rename'),
  duplicate: () => t('Duplicate'),
  moveToTop: () => t('Move to top level'),
  trash: () => t('Move to trash'),
};

/** A page's menu (T023): the row's ⋯, a right-click on the row, or Shift+F10
 *  on it. Headed by the page's title, so a sheet on a phone says which page
 *  it is for. */
export function PageMenu({ title, sections, favourite, onRun, ...m }: Common & { title: string; sections: PageAction[][]; favourite: boolean; onRun: (id: PageAction['id']) => void }) {
  return (
    <Menu open={m.open} sheet={m.sheet} label={t('Page actions')} title={title} backLabel={t('Back')} anchor={m.anchor} onClose={m.onClose} onClosed={m.onClosed}>
      {sections.map((section, i) => (
        <Fragment key={section[0].group}>
          {i > 0 && <MenuSeparator />}
          {section.map((a) => (
            <MenuItem
              key={a.id}
              icon={<MenuIcon fn={a.fn} />}
              label={a.id === 'favourite' ? (favourite ? t('Remove from favourites') : t('Add to favourites')) : PAGE_LABELS[a.id]()}
              danger={a.group === 'danger'}
              onClick={() => {
                m.onClose();
                onRun(a.id);
              }}
            />
          ))}
        </Fragment>
      ))}
    </Menu>
  );
}
