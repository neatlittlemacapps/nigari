import type { PageMeta, Workspace } from '../api';
import { LANGUAGES, pickLanguage, t } from '../i18n';
import { setTheme, themeChoice, type ThemeChoice } from '../theme';
import { Fragment } from 'react';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Menu, MenuItem, MenuSeparator, MenuSubmenu } from '../ui/Menu';
import { MenuIcon } from '../editor/menuIcons';
import type { PageAction } from '../actions/page';
import { TEMPLATE_ACTIONS, type TemplateAction } from '../actions/template';
import { WorkspaceMark } from './WorkspaceMark';
import { DarkIcon, LanguageIcon, LightIcon, NotesIcon, SignOutIcon, SystemIcon, ThemeIcon } from './icons';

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

// The labels web/'s switch uses (ThemeSwitch.tsx), in a menu's order.
const THEMES: { id: ThemeChoice; label: () => string; icon: () => JSX.Element }[] = [
  { id: 'light', label: () => t('Light'), icon: LightIcon },
  { id: 'dark', label: () => t('Dark'), icon: DarkIcon },
  { id: 'auto', label: () => t('Automatic (follows the system)'), icon: SystemIcon },
];

/** Headed by who is signed in and the release, the line the page list's
 *  foot carried (spec 034, US6): the theme, the language, Sign out. Notes
 *  mode joins in US9. Everything else web/'s menu holds (profile, password,
 *  two-step sign-in, tokens, administration) is #1211's group 5. */
export function PersonMenu({
  name,
  version,
  language,
  onLanguage,
  notesMode,
  onNotesMode,
  onSignOut,
  ...m
}: Common & {
  name: string;
  version: string;
  language: string;
  onLanguage: (language: string) => void;
  notesMode: boolean;
  onNotesMode: () => void;
  onSignOut: () => void;
}) {
  const theme = themeChoice();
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
      <MenuSubmenu id="theme" icon={<ThemeIcon />} label={t('Appearance')}>
        {THEMES.map(({ id, label, icon: Icon }) => (
          <MenuItem
            key={id}
            icon={<Icon />}
            label={label()}
            checked={theme === id}
            onClick={() => {
              m.onClose();
              // At once, and kept for the next visit and for web/ (theme.ts).
              setTheme(id);
            }}
          />
        ))}
      </MenuSubmenu>
      <MenuSubmenu id="language" icon={<LanguageIcon />} label={t('Language')}>
        <MenuItem
          icon={null}
          // Says which one the browser gives, as web/'s dialog does.
          label={t('Automatic ({value})', { value: LANGUAGES[pickLanguage()] })}
          checked={!language}
          onClick={() => {
            m.onClose();
            if (language) onLanguage('');
          }}
        />
        {Object.entries(LANGUAGES).map(([code, own]) => (
          <MenuItem
            key={code}
            icon={null}
            label={own}
            checked={language === code}
            onClick={() => {
              m.onClose();
              if (language !== code) onLanguage(code);
            }}
          />
        ))}
      </MenuSubmenu>
      {/* A switch, ticked when on: the notes list beside the page (US9). */}
      <MenuItem
        icon={<NotesIcon />}
        label={t('Notes mode')}
        multiple
        checked={notesMode}
        onClick={() => {
          m.onClose();
          onNotesMode();
        }}
      />
      <MenuSeparator />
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

/** What a page is now: what an item that turns something on or off says. */
export type PageState = { favourite: boolean; private?: boolean; shared?: boolean; described?: boolean; fullWidth?: boolean };

const PAGE_LABELS: Record<PageAction['id'], (is: PageState) => string> = {
  addInside: () => t('Add a page inside'),
  newDatabaseInside: () => t('New database inside'),
  description: (is) => (is.described ? t('Remove description') : t('Add a description')),
  comments: () => t('To the comments'),
  versionHistory: () => t('Version history'),
  favourite: (is) => (is.favourite ? t('Remove from favourites') : t('Add to favourites')),
  visibility: (is) => (is.private ? t('Make it visible to the workspace') : t('Make it private')),
  shareToWeb: (is) => (is.shared ? t('Shared') : t('Share to web (read-only link)')),
  openInNewTab: () => t('Open in new tab'),
  rename: () => t('Rename'),
  duplicate: () => t('Duplicate'),
  saveAsTemplate: () => t('Save as template'),
  moveToTop: () => t('Move to top level'),
  moveToWorkspace: () => t('Move to workspace'),
  fullWidth: () => t('Full width'),
  trash: () => t('Move to trash'),
};

export type PageMenuProps = Omit<Common, 'onClose'> & {
  /** How it closed; nothing when an item ran. */
  onClose: (by?: 'escape' | 'outside' | 'other') => void;
  /** Its accessible name. */
  label: string;
  /** Which page it is for, where that does not show beside it. */
  title?: string;
  sections: PageAction[][];
  is: PageState;
  /** Where the page can go: the other workspaces this person may write in. */
  elsewhere?: readonly Workspace[];
  /** `to`: the workspace chosen. */
  onRun: (id: PageAction['id'], to?: Workspace) => void;
};

/** A page's menu (T023): in the sidebar the row's ⋯, a right-click on the row,
 *  or Shift+F10 on it; on the page itself the ⋯ of its top bar (spec 037,
 *  T009). Headed by the page's title, so a sheet on a phone says which page
 *  it is for. */
export function PageMenu({ label, title, sections, is, elsewhere = [], onRun, ...m }: PageMenuProps) {
  const run = (id: PageAction['id'], to?: Workspace) => () => {
    m.onClose();
    onRun(id, to);
  };
  return (
    <Menu open={m.open} sheet={m.sheet} label={label} title={title} backLabel={t('Back')} anchor={m.anchor} onClose={m.onClose} onClosed={m.onClosed}>
      {sections.map((section, i) => (
        <Fragment key={section[0].group}>
          {i > 0 && <MenuSeparator />}
          {section.map((a) =>
            a.choice ? (
              <MenuSubmenu key={a.id} id={a.id} icon={<MenuIcon fn={a.fn} />} label={PAGE_LABELS[a.id](is)} long>
                {elsewhere.map((w) => (
                  <MenuItem key={w.id} icon={<WorkspaceMark ws={w} />} label={w.name} onClick={run(a.id, w)} />
                ))}
              </MenuSubmenu>
            ) : (
              <MenuItem
                key={a.id}
                icon={<MenuIcon fn={a.fn} />}
                label={PAGE_LABELS[a.id](is)}
                danger={a.group === 'danger'}
                {...(a.id === 'fullWidth' ? { checked: !!is.fullWidth, multiple: true } : {})}
                onClick={run(a.id)}
              />
            ),
          )}
        </Fragment>
      ))}
    </Menu>
  );
}

const TEMPLATE_LABELS: Record<TemplateAction['id'], () => string> = {
  editTemplate: () => t('Edit the template itself'),
  removeTemplateFlag: () => t('Remove template flag'),
  trash: () => t('Move to trash'),
};

/** A template's menu, from its row in the sidebar (spec 037, T027). */
export function TemplateMenu({ title, onRun, ...m }: Common & { title: string; onRun: (id: TemplateAction['id']) => void }) {
  return (
    <Menu open={m.open} sheet={m.sheet} label={t('Template actions')} title={title} backLabel={t('Back')} anchor={m.anchor} onClose={m.onClose} onClosed={m.onClosed}>
      {TEMPLATE_ACTIONS.map((a, i) => (
        <Fragment key={a.id}>
          {i > 0 && TEMPLATE_ACTIONS[i - 1].group !== a.group && <MenuSeparator />}
          <MenuItem
            icon={<MenuIcon fn={a.fn} />}
            label={TEMPLATE_LABELS[a.id]()}
            danger={a.group === 'danger'}
            onClick={() => {
              m.onClose();
              onRun(a.id);
            }}
          />
        </Fragment>
      ))}
    </Menu>
  );
}

/** Asked before a page goes to another workspace: what changes for who can
 *  see it (spec 037, FR-004). It can be moved back, so the answer is not red. */
export function MoveQuestion({ open, page, from, to, touch, onMove, onCancel }: { open: boolean; page: PageMeta; from: string; to: Workspace; touch: boolean; onMove: () => void; onCancel: () => void }) {
  const { name } = to;
  return (
    <ConfirmDialog
      open={open}
      touch={touch}
      title={t('Move “{title}” to “{name}”?', { title: page.title || t('Untitled'), name })}
      body={
        page.visibility === 'private'
          ? t('It stays private: in “{name}” only its owner and that workspace’s admins can see it. The pages inside it go along.', { name })
          : t('Everyone in “{name}” can then see it, with the pages inside it. People who are only in “{from}” no longer can.', { name, from })
      }
      confirmLabel={t('Move')}
      cancelLabel={t('Cancel')}
      onCancel={onCancel}
      onConfirm={onMove}
    />
  );
}
