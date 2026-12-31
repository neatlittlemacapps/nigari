import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { api } from '../api';
import { t } from '../i18n';

// The colours chosen for a workspace's tags (spec 037, T004): a tag has one
// colour wherever it stands, so they are held once for each workspace. The
// page's own workspace, not the sidebar's: a row opened by its address may be
// in another. Outside the shell, which drew the whole sidebar again when they
// came in, just as the page's text was about to show.

type Colours = Readonly<Record<string, string>>;
const NONE: Colours = {};
const held = new Map<string, Colours>();
/** Counts what was asked or picked: an answer asked for before is older. */
const turn = new Map<string, number>();
const listeners = new Set<() => void>();

function put(workspace: string, colours: Colours) {
  held.set(workspace, colours);
  listeners.forEach((l) => l());
}
function next(workspace: string): number {
  const n = (turn.get(workspace) ?? 0) + 1;
  turn.set(workspace, n);
  return n;
}
function read(workspace: string) {
  const n = next(workspace);
  // Without them each tag has the colour its name gives it.
  api.tagColours(workspace).then(
    (colours) => turn.get(workspace) === n && put(workspace, colours),
    () => {},
  );
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Signed out: the next person reads their own. */
export function forgetTagColours() {
  held.clear();
  turn.clear();
}

/** The colours by the tag in lower case, and picking one ('' for none): it
 *  shows at once; refused, the server's are read again and it is said. */
export function useTagColours(workspace: string, onError: (message: string) => void): [Colours, (tag: string, colour: string) => void] {
  const colours = useSyncExternalStore(subscribe, () => held.get(workspace) ?? NONE);
  useEffect(() => {
    if (workspace && !held.has(workspace)) read(workspace);
  }, [workspace]);
  const pick = useCallback(
    (tag: string, colour: string) => {
      const { [tag.toLowerCase()]: _, ...others } = held.get(workspace) ?? NONE;
      next(workspace);
      put(workspace, colour ? { ...others, [tag.toLowerCase()]: colour } : others);
      api.setTagColour(workspace, tag, colour || 'default').catch((e: unknown) => {
        onError((e instanceof Error && e.message) || t('Something went wrong. Try again.'));
        read(workspace);
      });
    },
    [workspace, onError],
  );
  return [colours, pick];
}
