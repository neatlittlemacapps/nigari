import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { OPTION_HEXES, optionSlug } from '../../../web/src/optionRules';
import { guessStatusGroup, orderByGroup } from '../../../web/src/statusRules';
import { normalizeCollectionConfig, type PropOption } from '../../../web/src/types';
import type { PersonalViewState } from '../../../web/src/viewState';
import { api, ApiError, type CollectionConfig, type Row } from '../api';
import { todayString } from '../format';
import { t } from '../i18n';
import { onRows } from '../live';
import { unsentOf, type Edit } from './unsent';
import type { ViewQuery } from './viewQuery';

// A database's data, live (spec 035, T011; plan R6, R7). Two hooks:
// useConfig reads its properties, views and what this person changed in them;
// useRows reads the rows of one query. Apart, because a database inside a
// document takes its views from the document (R6) and its rows from here.

/** An event for each row an agent writes: one reload for the lot. */
const SETTLE_MS = 400;
/** The first answer is small, so rows show soon (SC-002); the rest come in
 *  the largest batches the server gives. */
const FIRST = 100;
const BATCH = 500;
const RETRY_MS = 5000;

/** The server was not reached, or what stands before it answered in its
 *  place: worth sending again. Any other refusal is an answer. */
const unreachable = (e: unknown) => !(e instanceof ApiError) || ([502, 503, 504].includes(e.status) && !e.code);
const reason = (e: unknown) => (e instanceof ApiError ? e.message : t('Something went wrong. Try again.'));

/** Calls `reload` after changes to a database, together for a burst of them,
 *  and at once after a gap in the stream. */
function useLive(id: string, reload: () => void) {
  const timer = useRef<number>();
  const soon = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(reload, SETTLE_MS);
  }, [reload]);
  useEffect(() => {
    const stop = onRows(id, soon, reload);
    return () => {
      stop();
      window.clearTimeout(timer.current);
    };
  }, [id, soon, reload]);
  return soon;
}

export type Config = {
  /** null until the first answer. */
  config: CollectionConfig | null;
  /** This person's own filters and sort, by view. */
  personal: Record<string, PersonalViewState>;
  failed: boolean;
  reload: () => void;
  /** Adds an option to a property that holds options; answers its id. */
  addOption: (propId: string, name: string) => Promise<string>;
};

export function useConfig(id: string): Config {
  const [state, setState] = useState<{ config: CollectionConfig; personal: Record<string, PersonalViewState> } | null>(null);
  const [failed, setFailed] = useState(false);
  const seq = useRef(0);
  const reload = useCallback(() => {
    const n = ++seq.current;
    Promise.all([api.collection(id), api.personal(id)]).then(
      ([config, { states }]) => {
        if (n !== seq.current) return;
        const next = { config: normalizeCollectionConfig(config), personal: states };
        // The same answer keeps the old one: a row changed by somebody else
        // must not draw every cell anew.
        setState((cur) => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next));
        setFailed(false);
      },
      () => {
        if (n === seq.current) setFailed(true);
      },
    );
  }, [id]);
  useEffect(() => {
    reload();
    return () => void seq.current++;
  }, [reload]);
  useLive(id, reload);

  const addOption = useCallback(
    async (propId: string, name: string) => {
      // The properties as they are now: they are saved whole, and those on the
      // screen may be older than what an agent just added.
      const { schema } = await api.collection(id);
      const prop = schema.find((p) => p.id === propId);
      if (!prop) throw new ApiError(t('This property is no longer there.'), '');
      const options = prop.options ?? [];
      const known = options.find((o) => o.name.trim().toLowerCase() === name.toLowerCase());
      if (known) return known.id;
      const made: PropOption = { id: optionSlug(name, options), name, color: OPTION_HEXES[options.length % OPTION_HEXES.length] };
      if (prop.type === 'status') made.group = guessStatusGroup(name);
      const next = [...options, made];
      const saved = schema.map((p) => (p.id === propId ? { ...p, options: prop.type === 'status' ? orderByGroup(next) : next } : p));
      await api.putSchema(id, saved);
      // Shown at once; an answer under way may be from before it.
      seq.current++;
      setState((cur) => cur && { ...cur, config: { ...cur.config, schema: saved } });
      reload();
      return made.id;
    },
    [id, reload],
  );

  return { config: state?.config ?? null, personal: state?.personal ?? {}, failed, reload, addOption };
}

/** The field an edit is of: a property's id, or the row's name. */
export const TITLE = '__title';

export type Rows = {
  /** null until the first answer to this query. */
  rows: readonly Row[] | null;
  /** Every row is here: until then a total would be a wrong one. */
  complete: boolean;
  failed: boolean;
  /** Something typed has not reached the server. */
  unsaved: boolean;
  reload: () => void;
  /** Shows a value at once and saves it; refused, it goes back and
   *  `onRefused` says why. */
  set: (rowId: string, field: string, value: unknown) => void;
  /** A row just made, shown before the next answer holds it. */
  add: (row: Row) => void;
};

/** The rows of one query; null asks nothing (the views are not known yet, or
 *  the view is drawn otherwise). */
export function useRows(id: string, query: ViewQuery | null, onRefused: (why: string) => void): Rows {
  const today = todayString();
  const key = query && JSON.stringify([id, query, today]);
  const [answer, setAnswer] = useState<{ key: string; rows: Row[]; complete: boolean } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const epoch = useRef(0);
  const loading = useRef(false);
  // What the last load drew, so a reload swaps whole and only a new query
  // draws batch by batch: rows would otherwise vanish and come back.
  const drawn = useRef<string | null>(null);

  const load = useCallback(async () => {
    const mine = ++epoch.current;
    if (!key) return;
    const [, { filters, sort }] = JSON.parse(key) as [string, ViewQuery];
    loading.current = true;
    const found = new Map<string, Row>();
    let offset = 0;
    try {
      for (;;) {
        const got = await api.rows(id, filters, sort, offset ? BATCH : FIRST, { offset, today });
        if (mine !== epoch.current) return;
        offset += got.rows.length;
        // By id: a row added meanwhile pushes one into the next batch again.
        for (const r of got.rows) found.set(r.id, r);
        const complete = offset >= got.total || got.rows.length === 0;
        if (complete || drawn.current !== key) setAnswer({ key, rows: [...found.values()], complete });
        if (!complete) continue;
        drawn.current = key;
        break;
      }
      setFailed(null);
    } catch {
      if (mine === epoch.current) setFailed(key);
    }
    if (mine === epoch.current) loading.current = false;
  }, [id, key, today]);
  const reload = useCallback(() => void load(), [load]);
  useEffect(() => {
    reload();
    return () => void epoch.current++;
  }, [reload]);
  const soon = useLive(id, reload);

  // What this person changed and the server has not yet confirmed, laid over
  // its answers: a reload in between must not bring the old value back (R7).
  const { edits, sending, stuck } = useMemo(() => unsentOf(id), [id]);
  const [version, setVersion] = useState(0);
  const draw = useCallback(() => setVersion((v) => v + 1), []);
  const now = useRef({ onRefused, load, soon });
  now.current = { onRefused, load, soon };

  const push = useCallback(
    async (k: string) => {
      // One request at a time for each value, the newest last: sent side by
      // side, an older one could arrive after it and win.
      if (sending.has(k)) return;
      sending.add(k);
      for (let e = edits.get(k); e; e = edits.get(k)) {
        const { row, field, value } = e;
        try {
          await (field === TITLE ? api.updatePage(row, { title: String(value) }) : api.setValue(row, field, value));
        } catch (err) {
          if (unreachable(err)) {
            stuck.add(k);
            break;
          }
          // A later value of the same cell is tried on its own.
          if (edits.get(k) === e) {
            edits.delete(k);
            now.current.onRefused(reason(err));
          }
          stuck.delete(k);
          continue;
        }
        stuck.delete(k);
        if (edits.get(k) !== e) continue;
        edits.delete(k);
        setAnswer((cur) => cur && { ...cur, rows: cur.rows.map((r) => (r.id === row ? patched(r, field, value) : r)) });
        // An answer on its way was read before this value: ask again.
        if (loading.current) void now.current.load();
        else now.current.soon();
      }
      sending.delete(k);
      draw();
    },
    [draw, edits, sending, stuck],
  );

  const set = useCallback(
    (row: string, field: string, value: unknown) => {
      const k = `${row} ${field}`;
      edits.set(k, { row, field, value });
      draw();
      void push(k);
    },
    [draw, push, edits],
  );

  // What did not get through is sent again when the connection is back.
  const unsaved = stuck.size > 0;
  useEffect(() => {
    if (!unsaved) return;
    const again = () => {
      for (const k of [...stuck]) void push(k);
    };
    const timer = window.setInterval(again, RETRY_MS);
    window.addEventListener('online', again);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', again);
    };
  }, [unsaved, push, stuck]);

  const add = useCallback((row: Row) => setAnswer((cur) => cur && (cur.rows.some((r) => r.id === row.id) ? cur : { ...cur, rows: [...cur.rows, row] })), []);

  const shown = answer && answer.key === key ? answer : null;
  const rows = useMemo(() => {
    if (!shown || edits.size === 0) return shown?.rows ?? null;
    const by = new Map<string, Edit[]>();
    for (const e of edits.values()) by.set(e.row, [...(by.get(e.row) ?? []), e]);
    return shown.rows.map((r) => (by.get(r.id) ?? []).reduce((row, e) => patched(row, e.field, e.value), r));
    // `version` stands for the edits, which are kept outside React's state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, version]);

  return { rows, complete: !!shown?.complete, failed: !!key && failed === key, unsaved, reload, set, add };
}

const patched = (r: Row, field: string, value: unknown): Row => (field === TITLE ? { ...r, title: String(value) } : { ...r, props: { ...r.props, [field]: value } });
