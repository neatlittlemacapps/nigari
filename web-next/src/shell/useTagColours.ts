import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { t } from '../i18n';

// The colours chosen for a workspace's tags (spec 037, T004): a tag has one
// colour wherever it stands, so the shell holds them for every page. A colour
// picked shows at once; refused, the server's are read again and it is said.

const NONE: Record<string, string> = {};

export function useTagColours(workspace: string | undefined, onError: (message: string) => void): [Record<string, string>, (tag: string, colour: string) => void] {
  const [held, setHeld] = useState({ of: workspace, colours: NONE });
  const read = useCallback((id: string) => api.tagColours(id).then((colours) => setHeld({ of: id, colours }), () => {}), []);
  useEffect(() => {
    if (workspace) void read(workspace);
  }, [workspace, read]);
  const pick = useCallback(
    (tag: string, colour: string) => {
      if (!workspace) return;
      const { [tag.toLowerCase()]: _, ...others } = held.of === workspace ? held.colours : NONE;
      setHeld({ of: workspace, colours: colour ? { ...others, [tag.toLowerCase()]: colour } : others });
      api.setTagColour(workspace, tag, colour || 'default').catch((e: unknown) => {
        onError((e instanceof Error && e.message) || t('Something went wrong. Try again.'));
        void read(workspace);
      });
    },
    [workspace, held, read, onError],
  );
  return [held.of === workspace ? held.colours : NONE, pick];
}
