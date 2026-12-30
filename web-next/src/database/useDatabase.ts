import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { tidyViewsAfterSchema } from '../../../web/src/propertyDelete';
import { OPTION_HEXES, optionSlug } from '../../../web/src/optionRules';
import { guessStatusGroup, orderByGroup } from '../../../web/src/statusRules';
import { normalizeCollectionConfig, type PropDef, type PropOption, type StatusGroup, type ViewDef } from '../../../web/src/types';
import type { PersonalViewState } from '../../../web/src/viewState';
import { api, ApiError, type CollectionConfig, type Row, type RowSpot } from '../api';
import { todayString } from '../format';
import { t } from '../i18n';
import { onRows } from '../live';
import { change, listen, reason, sendAgain, stuckFor, TITLE, unsentOf, type Edit, type Unsent, type UnsentListener } from './unsent';
import { withPlace } from './rowOrder';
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

/** Options as they should be stored. Old data may hold a bare string, or an
 *  option without a name, which web/ draws too (its SelectCell). */
const optionsOf = (p: PropDef): PropOption[] =>
  ((p.options ?? []) as unknown[]).flatMap((o): PropOption[] => {
    if (typeof o === 'string') return [{ id: o, name: o, color: '' }];
    const { id, name } = (o ?? {}) as Partial<PropOption>;
    return id || name ? [{ ...(o as PropOption), id: String(id ?? name), name: String(name ?? id) }] : [];
  });
const readable = (config: CollectionConfig): CollectionConfig => ({ ...config, schema: config.schema.map((p) => (p.options ? { ...p, options: optionsOf(p) } : p)) });

/** Calls `reload` after changes to a database, together for a burst of them,
 *  and at once after a gap in the stream. */
export function useLive(id: string, reload: () => void, afterGap = reload) {
  const timer = useRef<number>();
  const soon = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(reload, SETTLE_MS);
  }, [reload]);
  useEffect(() => {
    const stop = onRows(id, soon, afterGap);
    return () => {
      stop();
      window.clearTimeout(timer.current);
    };
  }, [id, soon, afterGap]);
  return soon;
}

/** Asked more than once: the same properties give the same answer. */
export type SchemaChange = (schema: PropDef[]) => PropDef[];
export type ViewsChange = (views: ViewDef[], schema: PropDef[]) => ViewDef[];

export type Config = {
  /** null until the first answer. */
  config: CollectionConfig | null;
  /** This person's own filters and sort, by view. */
  personal: Record<string, PersonalViewState>;
  failed: boolean;
  reload: () => void;
  /** Adds an option to a property that holds options, a status's in `group`
   *  or the one its name suggests; answers its id. */
  addOption: (propId: string, name: string, group?: StatusGroup) => Promise<string>;
  /** Changes the properties, from the properties as they are by then. The
   *  views let go of a property it takes out. `now`: shown at once, and taken
   *  back when it is refused. */
  changeSchema: (change: SchemaChange, now?: boolean) => Promise<void>;
  /** Changes a view for everyone, from the view as it is by then. `now` as
   *  for the properties. */
  changeView: (viewId: string, change: (view: ViewDef, schema: PropDef[]) => Partial<ViewDef>, now?: boolean) => Promise<void>;
  /** Adds, moves or removes views. */
  changeViews: (change: ViewsChange, now?: boolean) => Promise<void>;
  /** Keeps the views as they are, for everyone, or lets them be changed. */
  lockViews: (on: boolean) => Promise<void>;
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
        const next = { config: readable(normalizeCollectionConfig(config)), personal: states };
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

  // One after another: the properties are read and saved whole, so two at a
  // time would each save without the other's option.
  const last = useRef<Promise<unknown>>(Promise.resolve());
  const addOption = useCallback(
    (propId: string, name: string, group?: StatusGroup) => {
      const add = async () => {
        // The properties as they are now: those on the screen may be older
        // than what an agent just added.
        const { schema } = await api.collection(id);
        const prop = schema.find((p) => p.id === propId);
        if (!prop) throw new ApiError(t('This property is no longer there.'), '');
        const options = optionsOf(prop);
        const known = options.find((o) => o.name.trim().toLowerCase() === name.toLowerCase());
        if (known) return known.id;
        const made: PropOption = { id: optionSlug(name, options), name, color: OPTION_HEXES[options.length % OPTION_HEXES.length] };
        if (prop.type === 'status') made.group = group ?? guessStatusGroup(name);
        const next = [...options, made];
        const saved = schema.map((p) => (p.id === propId ? { ...p, options: prop.type === 'status' ? orderByGroup(next) : next } : p));
        await api.putSchema(id, saved);
        // Shown at once; an answer under way may be from before it.
        seq.current++;
        setState((cur) => cur && { ...cur, config: readable({ ...cur.config, schema: saved }) });
        reload();
        return made.id;
      };
      const mine = last.current.then(add, add);
      last.current = mine;
      return mine;
    },
    [id, reload],
  );

  // Shown before they are saved. Laid over every answer until then, so a read
  // that began earlier does not bring the old name or order back.
  const [pending, setPending] = useState<readonly SchemaChange[]>([]);
  const changeSchema = useCallback(
    (change: SchemaChange, now = false) => {
      if (now) setPending((cur) => [...cur, change]);
      const settled = () => now && setPending((cur) => cur.filter((c) => c !== change));
      const save = async () => {
        // The properties are saved whole: what others did to them meanwhile stays.
        const fresh = readable(normalizeCollectionConfig(await api.collection(id)));
        const schema = change(fresh.schema);
        const gone = fresh.schema.some((p) => !schema.some((q) => q.id === p.id));
        // Locked views are the server's to keep: it refuses the change, and
        // says which view, when one of them uses the property.
        const views = gone && !fresh.viewsLocked ? tidyViewsAfterSchema(schema, fresh.views) : undefined;
        await api.putSchema(id, schema, views);
        seq.current++;
        setState((cur) => cur && { ...cur, config: readable({ ...cur.config, schema, views: views ?? cur.config.views }) });
        settled();
        reload();
      };
      const mine = last.current.then(save, save).catch((err) => {
        settled();
        throw err;
      });
      last.current = mine;
      return mine;
    },
    [id, reload],
  );

  const [pendingViews, setPendingViews] = useState<readonly ViewsChange[]>([]);
  const saveViews = useCallback(
    (change: ViewsChange, now: boolean, viewId?: string) => {
      if (now) setPendingViews((cur) => [...cur, change]);
      const settled = () => now && setPendingViews((cur) => cur.filter((c) => c !== change));
      const save = async () => {
        // Views are saved whole: what others did to them meanwhile stays.
        const { schema, views } = normalizeCollectionConfig(await api.collection(id));
        if (viewId !== undefined && !views.some((v) => v.id === viewId)) throw new ApiError(t('This view is no longer there.'), '');
        const saved = change(views, schema);
        await api.putViews(id, saved);
        seq.current++;
        setState((cur) => cur && { ...cur, config: { ...cur.config, views: saved } });
        settled();
        reload();
      };
      const mine = last.current.then(save, save).catch((err) => {
        settled();
        // Locked meanwhile, say: the screen shows what there is by now.
        reload();
        throw err;
      });
      last.current = mine;
      return mine;
    },
    [id, reload],
  );
  const changeViews = useCallback<Config['changeViews']>((change, now = false) => saveViews(change, now), [saveViews]);
  const changeView = useCallback<Config['changeView']>(
    (viewId, change, now = false) => saveViews((views, schema) => views.map((v) => (v.id === viewId ? { ...v, ...change(v, schema) } : v)), now, viewId),
    [saveViews],
  );
  const lockViews = useCallback(
    (on: boolean) => {
      // After what is still being saved: a lock would refuse it.
      const mine = last.current.then(
        () => api.lockViews(id, on),
        () => api.lockViews(id, on),
      ).then(({ viewsLocked }) => {
        seq.current++;
        setState((cur) => cur && { ...cur, config: { ...cur.config, viewsLocked } });
        reload();
      });
      last.current = mine;
      return mine;
    },
    [id, reload],
  );

  const config = useMemo(() => {
    if (!state) return null;
    if (!pending.length && !pendingViews.length) return state.config;
    const schema = pending.reduce((schema, change) => change(schema), state.config.schema);
    return { ...state.config, schema, views: pendingViews.reduce((views, change) => change(views, schema), state.config.views) };
  }, [state, pending, pendingViews]);
  return { config, personal: state?.personal ?? NOTHING, failed, reload, addOption, changeSchema, changeView, changeViews, lockViews };
}

const NOTHING: Record<string, PersonalViewState> = {};

export type Rows = {
  /** null until the first answer in this view. While another filter or sort
   *  of the same view is asked for, the rows it had. */
  rows: readonly Row[] | null;
  /** Every row is here: until then a total would be a wrong one. */
  complete: boolean;
  failed: boolean;
  /** Something typed has not reached the server. */
  unsaved: boolean;
  /** Which query these are the rows of. */
  key: string | null;
  /** Of what is shown by then: it may be called long after (an Undo). */
  reload: () => void;
  /** Shows a value at once and saves it; refused, it goes back and
   *  `onRefused` says why. */
  set: (rowId: string, field: string, value: unknown) => void;
  /** A row just made for the query `key`, shown before the next answer holds
   *  it. Nothing happens once another query is shown. */
  add: (row: Row, key: string | null) => void;
  /** Puts a row beside another, shown at once; refused, it goes back.
   *  `values` go with it, in the same request. */
  place: (row: string, spot: RowSpot, values?: Readonly<Record<string, unknown>>) => void;
  /** Gives a row these values, shown at once: several in one request. After
   *  whatever of the row is still on its way, so that the last move wins. */
  give: (row: string, values: Readonly<Record<string, unknown>>) => void;
};

/** The rows of one query of the view `scope`; null asks nothing (the views are
 *  not known yet, or the view is drawn otherwise). */
export function useRows(id: string, scope: string | undefined, query: ViewQuery | null, onRefused: (why: string) => void): Rows {
  const today = todayString();
  const key = query && JSON.stringify([id, query, today]);
  const [answer, setAnswer] = useState<{ key: string; scope: string | undefined; rows: Row[]; complete: boolean } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const epoch = useRef(0);
  const loading = useRef(false);
  // Something changed while a load ran: it is followed by another, not begun
  // again, or a database somebody keeps writing to would never be read whole.
  const again = useRef(false);
  // Values saved while a load runs: its answer may be from before them.
  const late = useRef<Edit[]>([]);

  const load = useCallback(async () => {
    const mine = ++epoch.current;
    if (!key) return;
    const [, { filters, sort }] = JSON.parse(key) as [string, ViewQuery];
    loading.current = true;
    again.current = false;
    late.current = [];
    const found = new Map<string, Row>();
    let offset = 0;
    try {
      for (let complete = false; !complete; ) {
        const got = await api.rows(id, filters, sort, offset ? BATCH : FIRST, { offset, today });
        if (mine !== epoch.current) return;
        offset += got.rows.length;
        // By id: a row added meanwhile pushes one into the next batch again.
        for (const r of got.rows) found.set(r.id, r);
        complete = offset >= got.total || got.rows.length === 0;
        for (const e of late.current) {
          const r = found.get(e.row);
          if (r) found.set(e.row, patched(r, e.field, e.value));
        }
        const next = { key, scope, rows: [...found.values()], complete };
        // Drawn batch by batch only while it shows more than is there: rows
        // would otherwise vanish and come back.
        setAnswer((cur) => (complete || cur?.key !== key || (!cur.complete && cur.rows.length < next.rows.length) ? next : cur));
      }
      setFailed(null);
    } catch {
      if (mine === epoch.current) setFailed(key);
    }
    if (mine !== epoch.current) return;
    loading.current = false;
    if (again.current) void load();
  }, [id, scope, key, today]);
  // From the start, also when a load runs: one asked for before the
  // connection went away may never be answered.
  const newest = useRef(load);
  newest.current = load;
  const reload = useCallback(() => void newest.current(), []);
  const follow = useCallback(() => {
    if (loading.current) again.current = true;
    else void load();
  }, [load]);
  useEffect(() => {
    void load();
    return () => {
      epoch.current++;
      loading.current = false;
    };
  }, [load]);
  const soon = useLive(id, follow, reload);

  // What this person changed and the server has not yet confirmed (unsent.ts)
  // is laid over its answers: a reload in between must not bring the old
  // value back (R7).
  const { unsent, version, unsaved } = useUnsent(id, undefined, onRefused, (e) => {
    setAnswer((cur) => cur && { ...cur, rows: cur.rows.map((r) => (r.id === e.row ? patched(r, e.field, e.value) : r)) });
    if (loading.current) late.current.push(e);
    // What is computed from it, and whether the row still belongs here.
    soon();
  });
  const set = useCallback((row: string, field: string, value: unknown) => change(id, row, field, value), [id]);

  const add = useCallback(
    (row: Row, to: string | null) => setAnswer((cur) => (!cur || cur.key !== to || cur.rows.some((r) => r.id === row.id) ? cur : { ...cur, rows: [...cur.rows, row] })),
    [],
  );

  // Rows on their way to another place, laid over every answer as values are.
  const [moves, setMoves] = useState<readonly { row: string; spot: RowSpot | null; values: Readonly<Record<string, unknown>> }[]>([]);
  const lastMove = useRef<Promise<unknown>>(Promise.resolve());
  const moving = useRef(new Set<{ row: string }>());
  const place = useCallback((row: string, spot: RowSpot | null, values: Readonly<Record<string, unknown>> = {}) => {
    const move = { row, spot, values };
    moving.current.add(move);
    setMoves((cur) => [...cur, move]);
    // One after another: a place is said by a neighbour, which may be moving.
    lastMove.current = lastMove.current
      .then(async () => (spot ? { ...values, [POSITION]: (await api.placeRow(row, spot, values)).position } : (await api.setValues(row, values), values)))
      .then(
        (saved) => {
          const edits = Object.entries(saved).map(([field, value]) => ({ row, field, value }));
          setAnswer((cur) => cur && { ...cur, rows: cur.rows.map((r) => (r.id === row ? edits.reduce((x, e) => patched(x, e.field, e.value), r) : r)) });
          if (loading.current) late.current.push(...edits);
          soon();
        },
        (err) => now.current(reason(err)),
      )
      .then(() => {
        moving.current.delete(move);
        setMoves((cur) => cur.filter((m) => m !== move));
      });
  }, [soon]);
  const give = useCallback(
    (row: string, values: Readonly<Record<string, unknown>>) => {
      const fields = Object.keys(values);
      // An older value of one of these that has not got through is drawn over a
      // move, and sent again after it: this one takes its place in that queue,
      // each value on its own.
      const waiting = [...unsent.edits.values()].some((e) => e.row === row && fields.includes(e.field));
      const onItsWay = [...moving.current].some((m) => m.row === row);
      if (waiting || (fields.length === 1 && !onItsWay)) fields.forEach((f) => set(row, f, values[f]));
      else place(row, null, values);
    },
    [unsent, set, place],
  );
  const now = useRef(onRefused);
  now.current = onRefused;

  const shown = answer && key && answer.scope === scope ? answer : null;
  const placed = useMemo(() => shown && moves.reduce<readonly Row[]>((rows, m) => (m.spot ? withPlace(rows, m.row, m.spot) : rows).map((r) => (r.id === m.row ? { ...r, props: { ...r.props, ...m.values } } : r)), shown.rows), [shown, moves]);
  const rows = useMemo(() => {
    if (!placed || unsent.edits.size === 0) return placed;
    const by = new Map<string, Edit[]>();
    for (const e of unsent.edits.values()) by.set(e.row, [...(by.get(e.row) ?? []), e]);
    return placed.map((r) => (by.get(r.id) ?? []).reduce((row, e) => patched(row, e.field, e.value), r));
    // `version` stands for the edits, which are kept outside React's state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placed, unsent, version]);

  return { rows, complete: !!shown?.complete, failed: !!key && failed === key, unsaved, key, reload, set, add, place, give };
}

/** What a screen shows of the values not yet confirmed: `version` changes with
 *  them, and `unsaved` says that something is stuck which is this screen's to
 *  tell. */
function useUnsent(id: string, row: string | undefined, onRefused: (why: string) => void, onSaved: (edit: Edit) => void): { unsent: Unsent; version: number; unsaved: boolean } {
  const unsent = useMemo(() => unsentOf(id), [id]);
  const [version, setVersion] = useState(0);
  const now = useRef({ onRefused, onSaved });
  now.current = { onRefused, onSaved };
  const listener = useMemo<UnsentListener>(
    () => ({
      row,
      changed: () => setVersion((v) => v + 1),
      saved: (e) => now.current.onSaved(e),
      refused: (why) => now.current.onRefused(why),
    }),
    [row],
  );
  useEffect(() => listen(unsent, listener), [unsent, listener]);

  // What did not get through is sent again when the connection is back.
  const stuck = unsent.stuck.size > 0;
  useEffect(() => {
    if (!stuck) return;
    const retry = () => sendAgain(unsent);
    const timer = window.setInterval(retry, RETRY_MS);
    window.addEventListener('online', retry);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', retry);
    };
  }, [stuck, unsent]);
  return { unsent, version, unsaved: stuckFor(unsent, listener) };
}

export type RowValues = { title: string; props: Record<string, unknown> };

/** One row's name and values, live, for its page (T022): `first` is what the
 *  page was read with. A value changed here shows in the table behind it at
 *  once, and the other way round, as both draw the same unsent edits. */
export function useRow(databaseId: string, rowId: string, first: RowValues, onRefused: (why: string) => void): RowValues & { unsaved: boolean } {
  const [read, setRead] = useState(first);
  const seq = useRef(0);
  const { unsent, version, unsaved } = useUnsent(databaseId, rowId, onRefused, (e) => {
    if (e.row === rowId) setRead((cur) => patched(cur, e.field, e.value));
    // What is computed from it, here or from another row.
    soon();
  });
  const load = useCallback(async () => {
    const mine = ++seq.current;
    try {
      // Read again when a save was confirmed meanwhile: the answer may be
      // from before it.
      for (let before = -1; before !== unsent.confirmed; ) {
        before = unsent.confirmed;
        const page = await api.page(rowId);
        if (mine !== seq.current) return;
        if (before === unsent.confirmed) setRead({ title: page.title, props: page.props ?? {} });
      }
    } catch {
      /* what is shown stays; the next change reads again */
    }
  }, [rowId, unsent]);
  useEffect(() => () => void seq.current++, []);
  const soon = useLive(databaseId, load);
  // The page was read before anything here listened: a value saved in the
  // table just before its row was opened is in no answer yet (code review).
  useEffect(() => void load(), [load]);
  return useMemo(
    () => ({ ...[...unsent.edits.values()].filter((e) => e.row === rowId).reduce((row, e) => patched(row, e.field, e.value), read), unsaved }),
    // `version` stands for the edits, which are kept outside React's state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [read, unsent, version, unsaved, rowId],
  );
}

/** Not a value but a row's place, among the edits a running load is patched
 *  with. */
const POSITION = '__position';
const patched = <R extends RowValues>(r: R, field: string, value: unknown): R => (field === POSITION ? { ...r, position: value } : field === TITLE ? { ...r, title: String(value) } : { ...r, props: { ...r.props, [field]: value } });
