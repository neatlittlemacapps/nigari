import type { Workspace } from '../api';
import { LANGUAGES, pickLanguage, t } from '../i18n';
import { setTheme, themeChoice, type ThemeChoice } from '../theme';
import { Fragment } from 'react';
import { Menu, MenuItem, MenuSeparator, MenuSubmenu } from '../ui/Menu';
import { MenuIcon } from '../editor/menuIcons';
import type { PageAction } from '../actions/page';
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

const PAGE_LABELS: Record<Exclude<PageAction['id'], 'favourite'>, () => string> = {
  addInside: () => t('Add a page inside'),
  newDatabaseInside: () => t('New database inside'),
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
