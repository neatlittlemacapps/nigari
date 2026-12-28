import { useCallback, useMemo, useRef } from 'react';
import { copyableViews, encodeEmbedLocal, readEmbedLocal, withOpenView, type EmbedViews } from '../../../web/src/embedViews';
import { tidyViewsAfterSchema } from '../../../web/src/propertyDelete';
import type { PropDef, ViewDef } from '../../../web/src/types';
import { isDrawn } from '../actions/view';
import { ApiError } from '../api';
import { t } from '../i18n';
import { useConfig, type Config } from './useDatabase';

// A database with a document's own views (spec 035, plan R6): the properties
// and rows are the database's, the views stand in the block's `local`
// (web/src/embedViews.ts), so changing one never changes the database's, and
// the database's lock says nothing about them. An embed of the old shape stays
// so until one of its views changes; opening another tab is no such change.

export type EmbedConfig = Config & {
  /** The open view. */
  viewId: string | null;
  open: (viewId: string) => void;
  /** The database's own views a new one can start from. Only those this
   *  frontend draws (FR-013). */
  copies: readonly ViewDef[];
};

const NONE: ViewDef[] = [];

export function useEmbedConfig(id: string, local: string, onLocal: (next: string) => void): EmbedConfig {
  const base = useConfig(id);
  const dbViews = base.config?.views;
  // What was written last, before the document has it: a view added and then
  // opened are two changes in one go.
  const now = useRef({ drawn: local, local, dbViews, schema: base.config?.schema ?? [], onLocal });
  if (now.current.drawn !== local) now.current.local = local;
  now.current = { ...now.current, drawn: local, dbViews, schema: base.config?.schema ?? [], onLocal };
  // An embed with nothing to show gets a table with an id of its own, another
  // on each reading: read once.
  const last = useRef<{ raw: string; dbViews: ViewDef[]; read: EmbedViews } | null>(null);
  const read = useCallback((raw: string, dbViews: ViewDef[]): EmbedViews => {
    if (last.current?.raw !== raw || last.current.dbViews !== dbViews) last.current = { raw, dbViews, read: readEmbedLocal(raw, dbViews, t('Table')) };
    return last.current.read;
  }, []);

  const change = useCallback(
    (make: (from: EmbedViews) => EmbedViews) => {
      const { local, dbViews, onLocal } = now.current;
      if (!dbViews) return;
      const { viewId, views } = make(read(local, dbViews));
      now.current.local = encodeEmbedLocal(views.some((v) => v.id === viewId) ? viewId : views[0].id, views);
      onLocal(now.current.local);
    },
    [read],
  );
  const changeView = useCallback<Config['changeView']>(
    async (viewId, make) =>
      change((from) => {
        if (!from.views.some((v) => v.id === viewId)) throw new ApiError(t('This view is no longer there.'), '');
        return { ...from, views: from.views.map((v) => (v.id === viewId ? { ...v, ...make(v, now.current.schema) } : v)) };
      }),
    [change],
  );
  const changeViews = useCallback<Config['changeViews']>(async (make) => change((from) => ({ ...from, views: make(from.views, now.current.schema) })), [change]);
  // The database lets its own views go of a deleted property; these stand here.
  const { changeSchema: changeBase } = base;
  const changeSchema = useCallback<Config['changeSchema']>(
    async (make, atOnce) => {
      let gone = false;
      let left: PropDef[] = [];
      await changeBase((schema) => {
        left = make(schema);
        gone ||= schema.some((p) => !left.some((q) => q.id === p.id));
        return left;
      }, atOnce);
      if (gone) change((from) => ({ ...from, views: tidyViewsAfterSchema(left, from.views) }));
    },
    [changeBase, change],
  );
  const open = useCallback((viewId: string) => {
    const { local, dbViews, onLocal } = now.current;
    if (!dbViews) return;
    now.current.local = withOpenView(local, dbViews, viewId, t('Table'));
    onLocal(now.current.local);
  }, []);

  const own = useMemo(() => (dbViews ? read(local, dbViews) : null), [read, local, dbViews]);
  const config = useMemo(() => base.config && own && { ...base.config, views: own.views, viewsLocked: null }, [base.config, own]);
  const copies = useMemo(() => (dbViews ? copyableViews(dbViews).filter((v) => isDrawn(v.type)) : NONE), [dbViews]);
  return { ...base, config, changeSchema, changeView, changeViews, viewId: own?.viewId ?? null, open, copies };
}
