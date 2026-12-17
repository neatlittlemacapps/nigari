import type { Workspace } from '../api';
import { t } from '../i18n';
import { Menu, MenuItem } from '../ui/Menu';
import { WorkspaceMark } from './WorkspaceMark';
import { SignOutIcon } from './icons';

// The sidebar's two menus (spec 034): the workspaces and the person's. A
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
