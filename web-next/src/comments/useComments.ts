import { useCallback, useEffect, useState } from 'react';
import { api, type Comment } from '../api';

// A page's comments, for the marks beside its blocks and the top bar's count
// (spec 033 slice 6, C3): loaded with the page, before the panel's own chunk
// (pages/Comments.tsx) is.

/** The page's comments, loaded with the page and again after a change. */
export function useComments(pageId: string) {
  const [list, setList] = useState<Comment[]>([]);
  const reload = useCallback(
    () =>
      api
        .comments(pageId)
        .then(setList)
        .catch(() => {}),
    [pageId],
  );
  useEffect(() => {
    setList([]);
    void reload();
  }, [reload]);
  return { list, reload };
}

/** Open comments per block, for the marks beside the blocks (C3). */
export function openCounts(list: readonly Comment[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const c of list) if (!c.resolvedAt && c.blockId) counts.set(c.blockId, (counts.get(c.blockId) ?? 0) + 1);
  return counts;
}

