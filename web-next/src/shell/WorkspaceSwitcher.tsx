import { lazy, Suspense, useRef, useState } from 'react';
import type { Workspace } from '../api';
import { NavRow } from '../ui/NavRow';
import { WorkspaceMark } from './WorkspaceMark';

// The workspace switcher at the head of the sidebar (spec 034, T017; mockup
// C1): the workspace's symbol and name, a menu of the person's workspaces.
// The choice is kept in nigari-ws by the shell, the same key web/ reads.

const WorkspaceMenu = lazy(() => import('./menus').then((m) => ({ default: m.WorkspaceMenu })));

export function WorkspaceSwitcher({
  workspaces,
  current,
  onPick,
  touch,
}: {
  workspaces: Workspace[];
  current: Workspace | undefined;
  onPick: (id: string) => void;
  touch: boolean;
}) {
  const [open, setOpen] = useState(false);
  // Mounted from the first opening on, so it can play its closing.
  const [used, setUsed] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  if (!current) return null;
  return (
    <>
      <NavRow
        ref={button}
        strong
        menu
        expanded={open}
        touch={touch}
        icon={<WorkspaceMark ws={current} />}
        label={current.name}
        onClick={() => {
          setUsed(true);
          setOpen(!open);
        }}
      />
      {used && (
        <Suspense fallback={null}>
          <WorkspaceMenu
            open={open}
            sheet={touch}
            workspaces={workspaces}
            current={current.id}
            onPick={onPick}
            anchor={() => button.current?.getBoundingClientRect() ?? null}
            onClose={() => setOpen(false)}
            onClosed={() => button.current?.focus()}
          />
        </Suspense>
      )}
    </>
  );
}
