import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { cardImageChoice, cardImageProps, cardImagePropValue } from '../../../web/src/cardImage';
import { fullOrder } from '../../../web/src/columnOrder';
import { copyDatabaseView, moveView, newEmbedViewId, removeView } from '../../../web/src/embedViews';
import { MAX_QUICK_FILTERS, quickFilterProps } from '../../../web/src/quickFilters';
import type { PropDef, ViewDef, ViewsLock } from '../../../web/src/types';
import { calendarProp } from '../../../web/src/monthDays';
import { timelineProps } from '../../../web/src/timelineBars';
import { newDateName, switchLayout } from '../../../web/src/viewLayout';
import { endsFormLink } from '../../../web/src/layoutPlan';
import { drawnKinds, isDrawn, viewMenu, type DrawnKind, type ViewAction } from '../actions/view';
import { api } from '../api';
import { MenuIcon } from '../editor/menuIcons';
import { formatMoment, formatNumber } from '../format';
import { t } from '../i18n';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Menu, MenuItem, MenuSeparator, MenuSubmenu } from '../ui/Menu';
import { PanelAction, PanelSection } from '../ui/PanelParts';
import { tabOf, type TabsProps } from '../ui/Tabs';
import { EditorPanel, SavedField } from '../ui/ValueEditor';
import { TypeIcon } from './propertyTypes';
import { isFillable } from './formAnswers';
import { reason } from './unsent';
import type { Config } from './useDatabase';
import { useMenu } from './useMenu';
import { neverUsed } from './useProperties';

// A database's views and what can be changed in them (spec 035, T045; mockup
// approved 2026-12-27): each tab has its menu, a + makes another view, and
// after the tabs stands who locked them. On a phone one button opens a sheet
// with all of that. Everything here changes a view for everyone, so it is
// offered to whoever may do that, and to nobody while the views are locked:
// what the server would refuse is not shown (FR-018).

export type ViewsOptions = {
  /** The database's id: a relation to itself can hold sub-items. */
  id: string;
  views: readonly ViewDef[];
  /** The open one. */
  view: ViewDef | undefined;
  schema: readonly PropDef[];
  lock: ViewsLock | null;
  /** May change the views' place: the database, or the document they are in. */
  canEdit: boolean;
  /** The views are a document's own. A new one can start from a copy of the
   *  database's (`copies`, of the database `name`). */
  document?: { root: RefObject<HTMLElement>; name: string; copies: readonly ViewDef[] };
  phone: boolean;
  config: Pick<Config, 'changeView' | 'changeViews' | 'lockViews' | 'changeSchema'>;
  /** May change the database's properties: a calendar needs a date. */
  mayChange: boolean;
  onPick: (viewId: string) => void;
  onSay: (text: string) => void;
};

export type Views = {
  /** Given to the tabs of a wide screen. */
  tabs: Pick<TabsProps, 'menu' | 'add' | 'after'>;
  /** A phone's one button. */
  button: ReactNode;
  boxes: ReactNode;
  /** Asks, and gives the database a date property. */
  addDate: () => void;
};

export function useViews({ id, views, view, schema, lock, canEdit, document: inside, phone, config, mayChange, onPick, onSay }: ViewsOptions): Views {
  const { changeView, changeViews, lockViews, changeSchema } = config;
  const maySave = canEdit && !lock;
  const button = useRef<HTMLButtonElement>(null);
  const from = useRef<HTMLElement | null>(null);
  const menu = useMenu<string>();
  const list = useMenu<true>();
  const more = useMenu<true>();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ view: ViewDef; link: boolean } | null>(null);
  /** The only form is about to become another kind, and is shared. */
  const [unlinking, setUnlinking] = useState<(() => void) | null>(null);
  const [locked, setLocked] = useState(false);

  const picked = views.find((v) => v.id === menu.for);
  const refused = (err: unknown) => onSay(reason(err));
  const save = (viewId: string, change: (now: ViewDef) => Partial<ViewDef>) => void changeView(viewId, change, true).catch(refused);
  /** Its tab, or a phone's button. */
  const at = (viewId: string) => (phone ? button.current : tabOf(viewId, inside?.root.current ?? undefined));
  const rename = (viewId: string) => {
    from.current = at(viewId);
    setRenaming(viewId);
  };
  /** Once its tab is drawn. */
  const soon = (then: () => void) => requestAnimationFrame(then);

  /** Whether a public form link stops working with this view (spec 018, FR-008):
   *  the database's only form, shared. Not known counts as no, as in web/. */
  const endsLink = async (v: ViewDef) => endsFormLink([...views], v, !!inside) && (await api.formShared(id).then((s) => s.shared, () => false));

  // A calendar or a timeline without a date has nowhere to draw a row (US2.3):
  // the property is offered first, in web/'s words, and then the view follows.
  const [dateless, setDateless] = useState<{ confirm: string; then?: (schema: PropDef[]) => void } | null>(null);
  const withDate = (kind: DrawnKind, confirm: string, then: (schema: PropDef[]) => void) => {
    if ((kind !== 'calendar' && kind !== 'timeline') || schema.some((p) => p.type === 'date')) return then([...schema]);
    if (mayChange) setDateless({ confirm, then });
    else onSay(t('This layout shows rows by date, and the database has no date property. Someone who can edit the database can add one.'));
  };
  const dateName = newDateName([...schema], t('Date'));
  const giveDate = async () => {
    const then = dateless?.then;
    setDateless(null);
    const made: PropDef = { id: neverUsed('date'), name: dateName, type: 'date' };
    try {
      // Another person's, added meanwhile, does as well.
      await changeSchema((all) => (all.some((p) => p.type === 'date') ? all : [...all, made]), true);
      then?.([...schema, made]);
    } catch (err) {
      refused(err);
    }
  };

  const add = (from: ViewDef | DrawnKind, schema: PropDef[]) => {
    const taken = new Set(views.map((v) => v.id));
    const copy = typeof from !== 'string';
    const first = copy ? t('Copy of {name}', { name: from.name }) : KINDS[from]();
    const made: ViewDef = copy ? copyDatabaseView(from, taken, first) : { ...switchLayout({ id: newEmbedViewId(taken), name: '', type: 'table' }, from, schema).view, name: first };
    // Not a table that became a board: it has no groups to give back.
    if (!copy) delete made.grouped;
    for (let n = 2; views.some((v) => v.name === made.name); n++) made.name = `${first} ${formatNumber(n)}`;
    void changeViews((all) => (all.some((v) => v.id === made.id) ? all : [...all, made]), true).catch(refused);
    onPick(made.id);
    soon(() => rename(made.id));
  };
  /** Another view: first which kind, or which one to copy. */
  const start = (at: HTMLElement | null) => at && more.show(true, at);
  const remove = (gone: ViewDef) => {
    const index = views.findIndex((v) => v.id === gone.id);
    const next = gone.id === view?.id ? views[index + 1] ?? views[index - 1] : view;
    void changeViews((all) => removeView(all, '', gone.id).views, true).catch(refused);
    if (!next) return;
    if (next.id !== view?.id) onPick(next.id);
    // Its own tab, which had the focus, is gone.
    soon(() => at(next.id)?.focus());
  };

  // ---- A view's menu ----

  const label = (a: ViewAction) => (phone && LABELS_LISTED[a.id] ? LABELS_LISTED[a.id]! : LABELS[a.id])();
  const run = (a: ViewAction, v: ViewDef) => {
    if (a.id === 'rename') menu.close(() => rename(v.id));
    else if (a.id === 'remove') {
      // Where the question gives the focus back.
      menu.close(() => {
        at(v.id)?.focus();
        void endsLink(v).then((link) => setAsking({ view: v, link }));
      });
    } else {
      menu.close();
      if (a.id === 'lockViews') void lockViews(true).catch(refused);
      else void changeViews((all) => moveView(all, v.id, a.id === 'moveLeft' ? -1 : 1), true).catch(refused);
    }
  };
  const choice = (a: ViewAction, v: ViewDef) => {
    const sub = (value: string, items: ReactNode, long?: boolean) => (
      <MenuSubmenu key={a.id} id={a.id} icon={<MenuIcon fn={a.fn} />} label={label(a)} value={value} long={long}>
        {items}
      </MenuSubmenu>
    );
    const pick = (change: () => Partial<ViewDef>) => () => {
      menu.close();
      save(v.id, change);
    };
    const tick = (p: PropDef, checked: boolean, change: (now: ViewDef) => Partial<ViewDef>, disabled?: boolean) => (
      <MenuItem key={p.id} icon={<TypeIcon type={p.type} />} label={p.name} multiple checked={checked} disabled={disabled} keepOpen onClick={() => save(v.id, change)} />
    );
    if (a.id === 'layout') {
      // It keeps every setting it has, for when it is turned back (spec 018).
      const turn = (kind: DrawnKind) => () => {
        if (kind === v.type) return menu.close();
        // Where a question gives the focus back.
        menu.close(() => {
          at(v.id)?.focus();
          const go = () => withDate(kind, t('Add and switch'), () => turned(kind));
          void endsLink(v).then((link) => (link ? setUnlinking(() => go) : go()));
        });
      };
      const turned = (kind: DrawnKind) =>
        void changeView(
          v.id,
          (now, all) => {
            const { view: next } = switchLayout(now, kind, all, (type) => (isDrawn(type) ? KINDS[type]() : ''));
            // What it let go of is told so, or it would be kept.
            const gone = Object.fromEntries(Object.keys(now).filter((key) => !(key in next)).map((key) => [key, undefined]));
            return { ...gone, ...next };
          },
          true,
        ).catch(refused);
      return sub(isDrawn(v.type) ? KINDS[v.type]() : '', drawnKinds(!!inside).map((kind) => <MenuItem key={kind} icon={null} label={KINDS[kind]()} checked={kind === v.type} onClick={turn(kind)} />));
    }
    if (a.id === 'propertyVisibility') {
      // A form asks for what can be filled in, in the database's own order.
      const form = v.type === 'form';
      const fit = form ? schema.filter(isFillable) : schema;
      if (!fit.length) return null;
      const hidden = new Set(v.hidden);
      const all = form ? fit : fullOrder(fit.map((p) => p.id), v.colOrder).map((x) => fit.find((p) => p.id === x)!);
      /** Those it does not list stay as they are, for when it is another kind. */
      const others = (now: ViewDef) => (now.hidden ?? []).filter((x) => !all.some((p) => p.id === x));
      const shown = all.filter((p) => !hidden.has(p.id)).length;
      return sub(
        t('{n} of {total}', { n: formatNumber(shown), total: formatNumber(all.length) }),
        <>
          {all.map((p) => tick(p, !hidden.has(p.id), (now) => ({ hidden: hidden.has(p.id) ? (now.hidden ?? []).filter((x) => x !== p.id) : [...(now.hidden ?? []).filter((x) => x !== p.id), p.id] })))}
          <MenuSeparator />
          <MenuItem icon={null} label={t('Show all')} disabled={shown === all.length} keepOpen onClick={() => save(v.id, (now) => ({ hidden: others(now) }))} />
          <MenuItem icon={null} label={t('Hide all')} disabled={shown === 0} keepOpen onClick={() => save(v.id, (now) => ({ hidden: [...others(now), ...all.map((p) => p.id)] }))} />
        </>,
        true,
      );
    }
    if (a.id === 'openRowsIn') {
      const ways = [
        { value: undefined, text: t('Full page') },
        { value: 'side_peek', text: t('Side peek') },
        { value: 'center_peek', text: t('Center peek') },
      ] as const;
      return sub(
        ways.find((w) => w.value === v.openIn)?.text ?? t('Full page'),
        ways.map((w) => <MenuItem key={w.value ?? ''} icon={null} label={w.text} checked={w.value === v.openIn} onClick={pick(() => ({ openIn: w.value }))} />),
      );
    }
    if (a.id === 'quickFilters') {
      const fit = quickFilterProps([...schema]);
      if (!fit.length) return null;
      const on = (v.quickFilters ?? []).filter((x) => fit.some((p) => p.id === x));
      return sub(
        on.length ? formatNumber(on.length) : t('Off'),
        fit.map((p) => tick(p, on.includes(p.id), (now) => ({ quickFilters: on.includes(p.id) ? (now.quickFilters ?? []).filter((x) => x !== p.id) : [...(now.quickFilters ?? []).filter((x) => x !== p.id), p.id] }), !on.includes(p.id) && on.length >= MAX_QUICK_FILTERS)),
        true,
      );
    }
    if (a.id === 'cardImage') {
      // One that names a property that is gone reads as Automatic, as the cards
      // draw it (web/'s cardImage.ts).
      const now = cardImageChoice(v.cardImage, [...schema]);
      const ways = [
        { value: 'auto', text: t('Automatic') },
        { value: 'cover', text: t('Page cover') },
        { value: 'content', text: t('Page content') },
        ...cardImageProps([...schema]).map((p) => ({ value: cardImagePropValue(p.id), text: p.name, type: p.type })),
        { value: 'none', text: t('No image') },
      ];
      return sub(
        ways.find((w) => w.value === now)!.text,
        ways.map((w) => <MenuItem key={w.value} icon={'type' in w ? <TypeIcon type={w.type} /> : null} label={w.text} checked={w.value === now} onClick={pick(() => ({ cardImage: w.value === 'auto' ? undefined : w.value }))} />),
      );
    }
    if (a.id === 'endDate') {
      const { start, end } = timelineProps(v, schema);
      const fit = schema.filter((p) => p.type === 'date' && p !== start);
      if (!start || !fit.length) return null;
      return sub(end?.name ?? t('No end date'), [
        <MenuItem key="off" icon={null} label={t('No end date')} checked={!end} onClick={pick(() => ({ endDateProp: undefined }))} />,
        ...fit.map((p) => <MenuItem key={p.id} icon={<TypeIcon type={p.type} />} label={p.name} checked={p === end} onClick={pick(() => ({ endDateProp: p.id }))} />),
      ]);
    }
    if (a.id === 'dateProperty' || a.id === 'startDate') {
      const now = calendarProp(v, schema);
      if (!now) return null;
      return sub(
        now.name,
        schema.filter((p) => p.type === 'date').map((p) => <MenuItem key={p.id} icon={<TypeIcon type={p.type} />} label={p.name} checked={p === now} onClick={pick(() => ({ dateProp: p.id }))} />),
      );
    }
    // Sub-items hang in a relation of the database to itself.
    const fit = subItemProps(id, schema);
    if (!fit.length) return null;
    const now = fit.find((p) => p.id === v.subItemProp);
    return sub(now?.name ?? t('Off'), [
      <MenuItem key="off" icon={null} label={t('Off')} checked={!now} onClick={pick(() => ({ subItemProp: undefined }))} />,
      ...fit.map((p) => <MenuItem key={p.id} icon={<TypeIcon type={p.type} />} label={p.name} checked={p === now} onClick={pick(() => ({ subItemProp: p.id }))} />),
    ]);
  };
  const index = picked ? views.indexOf(picked) : -1;
  const cannot = (a: ViewAction) => (a.id === 'moveLeft' && index === 0) || (a.id === 'moveRight' && index === views.length - 1);
  const menuBox = (
    <Menu
      {...menu.menu}
      // Locked by somebody else while it was open: nothing in it would do.
      open={menu.menu.open && maySave}
      sheet={phone}
      label={t('View settings')}
      title={picked?.name}
      backLabel={t('Back')}
      onBack={() => menu.close(() => button.current && list.show(true, button.current))}
    >
      {picked &&
        viewMenu(isDrawn(picked.type) ? picked.type : undefined, !!inside)
          // The last view stays: there is always one.
          .map((section) => section.filter((a) => a.id !== 'remove' || views.length > 1))
          .filter((section) => section.length > 0)
          .map((section, i) => [
            i > 0 && <MenuSeparator key={`line ${i}`} />,
            ...section.map((a) =>
              a.choice ? choice(a, picked) : <MenuItem key={a.id} icon={<MenuIcon fn={phone && a.id === 'moveLeft' ? 'moveUp' : phone && a.id === 'moveRight' ? 'moveDown' : a.fn} />} label={label(a)} danger={a.group === 'danger'} disabled={cannot(a)} onClick={() => run(a, picked)} />,
            ),
          ])}
    </Menu>
  );

  // ---- A name, a question, and who locked them ----

  const named = views.find((v) => v.id === renaming);
  const showLock = (el: HTMLElement | null) => {
    from.current = el;
    setLocked(true);
  };
  const boxes = (
    <>
      {menuBox}
      <EditorPanel open={!!named && maySave} onClose={() => setRenaming(null)} from={from} sheet={phone} label={t('Rename view')} doneLabel={t('Done')} head={{}}>
        {named && (
          <PanelSection>
            <SavedField
              key={named.id}
              first
              label={t('Name')}
              value={named.name}
              finger={phone}
              refuse={(text) => (text ? undefined : t('Enter a name.'))}
              onSave={(name) => save(named.id, () => ({ name }))}
              onEnter={() => setRenaming(null)}
            />
          </PanelSection>
        )}
      </EditorPanel>
      <ConfirmDialog
        open={!!asking}
        title={t('Remove the view “{name}”?', { name: asking?.view.name ?? '' })}
        body={[inside ? t('It goes from this document, with its settings. The database and its rows stay.') : t('It goes for everyone, with its settings. The rows stay.'), asking?.link && t('The public form link stops working until there is a form view again.')].filter(Boolean).join(' ')}
        confirmLabel={t('Remove view')}
        cancelLabel={t('Cancel')}
        destructive
        touch={phone}
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          setAsking(null);
          if (asking) remove(asking.view);
        }}
      />
      <ConfirmDialog
        open={!!unlinking}
        title={t('Change the layout?')}
        body={t('This is the only form view, and the database has a public form link. The link stops working until there is a form view again.')}
        confirmLabel={t('Change layout')}
        cancelLabel={t('Cancel')}
        touch={phone}
        onCancel={() => setUnlinking(null)}
        onConfirm={() => {
          setUnlinking(null);
          unlinking?.();
        }}
      />
      <ConfirmDialog
        open={!!dateless}
        title={t('Add a date property?')}
        body={[t('This layout shows rows by date, and the database has no date property. Add one named {name}?', { name: dateName }), inside && t('This changes the database and every view of it, everywhere.')].filter(Boolean).join(' ')}
        confirmLabel={dateless?.confirm ?? t('Add')}
        cancelLabel={t('Cancel')}
        touch={phone}
        onCancel={() => setDateless(null)}
        onConfirm={() => void giveDate()}
      />
      <EditorPanel
        open={locked && !!lock}
        onClose={() => setLocked(false)}
        from={from}
        sheet={phone}
        label={t('The views are locked')}
        doneLabel={t('Done')}
        head={{}}
        foot={
          canEdit && (
            <PanelAction
              icon={<MenuIcon fn="unlockViews" />}
              label={t('Unlock views')}
              finger={phone}
              onClick={() => {
                setLocked(false);
                // The button this was opened from goes with the lock.
                void lockViews(false).then(() => soon(() => view && at(view.id)?.focus()), refused);
              }}
            />
          )
        }
      >
        <div className="flex flex-col gap-100 px-150 py-100 text-sm text-text-muted">
          {lock && <p className="m-0 text-text-default">{t('Locked by {name} on {date}', { name: lock.byName || t('Someone'), date: formatMoment(lock.at) })}</p>}
          <p className="m-0">{t('Nobody can change, add or remove its views until they are unlocked. Rows can still be edited.')}</p>
        </div>
      </EditorPanel>
      <Menu {...list.menu} sheet label={t('Views')} title={t('Views')} backLabel={t('Back')}>
        {views.map((v) => (
          <MenuItem
            key={v.id}
            icon={null}
            label={v.name}
            checked={v.id === view?.id}
            onClick={() => {
              list.close();
              onPick(v.id);
            }}
          />
        ))}
        {(maySave || lock) && <MenuSeparator />}
        {maySave && <MenuItem icon={<MenuIcon fn="addView" />} label={t('New view')} onClick={() => list.close(() => start(button.current))} />}
        {maySave && view && <MenuItem icon={<MenuIcon fn="viewSettings" />} label={t('Settings of “{name}”', { name: view.name })} onClick={() => list.close(() => button.current && menu.show(view.id, button.current))} />}
        {lock && <MenuItem icon={<MenuIcon fn="lockViews" />} label={t('The views are locked')} onClick={() => list.close(() => showLock(button.current))} />}
      </Menu>
      <Menu
        {...more.menu}
        // Locked by somebody else while it was open.
        open={more.menu.open && maySave}
        sheet={phone}
        label={t('New view')}
        title={phone ? t('New view') : undefined}
        backLabel={t('Back')}
      >
        {drawnKinds(!!inside).map((kind) => (
          <MenuItem key={kind} icon={null} label={KINDS[kind]()} onClick={() => more.close(() => withDate(kind, t('Add'), (all) => add(kind, all)))} />
        ))}
        {!!inside?.copies.length && <MenuSeparator />}
        {inside?.copies.map((v) => <MenuItem key={v.id} icon={null} label={t('Copy of {name}', { name: v.name })} onClick={() => more.close(() => add(v, [...schema]))} />)}
      </Menu>
    </>
  );

  return {
    tabs: {
      menu: maySave ? { hint: t('Press again for the view’s settings'), open: menu.show } : undefined,
      add: maySave ? { label: t('New view'), onAdd: start } : undefined,
      after: lock && (
        <Button emphasis="low" tone="primary" size="sm" icon={<MenuIcon fn="lockViews" />} aria-haspopup="dialog" aria-expanded={locked} onClick={(e) => showLock(e.currentTarget as HTMLElement)}>
          {t('Locked')}
        </Button>
      ),
    },
    button: view && (
      <Button ref={button} size="finger" cut icon={lock ? <MenuIcon fn="lockViews" /> : undefined} aria-haspopup="menu" aria-expanded={list.menu.open} aria-label={lock ? t('View: {name}, locked', { name: view.name }) : t('View: {name}', { name: view.name })} onClick={() => button.current && list.show(true, button.current)}>
        {view.name}
      </Button>
    ),
    boxes,
    addDate: () => setDateless({ confirm: t('Add') }),
  };
}

/** The relations that can hold a row's sub-items: those of a database to
 *  itself. */
export const subItemProps = (id: string, schema: readonly PropDef[]) => schema.filter((p) => p.type === 'relation' && p.relationCollection === id);

/** A kind of view, as it is offered and as a new one is named. */
const KINDS: Record<DrawnKind, () => string> = { table: () => t('Table'), board: () => t('Board'), list: () => t('List'), gallery: () => t('Gallery'), calendar: () => t('Calendar'), timeline: () => t('Timeline'), chart: () => t('Chart'), form: () => t('Form') };

const LABELS: Record<ViewAction['id'], () => string> = {
  rename: () => t('Rename'),
  layout: () => t('Layout'),
  propertyVisibility: () => t('Properties'),
  openRowsIn: () => t('Open rows in'),
  cardImage: () => t('Card image'),
  dateProperty: () => t('Date property'),
  startDate: () => t('Start date'),
  endDate: () => t('End date'),
  quickFilters: () => t('Quick filters'),
  subItems: () => t('Sub-items'),
  moveLeft: () => t('Move left'),
  moveRight: () => t('Move right'),
  lockViews: () => t('Lock views'),
  remove: () => t('Remove view'),
};
/** Where the views stand under each other. */
const LABELS_LISTED: Partial<Record<ViewAction['id'], () => string>> = { moveLeft: () => t('Move up'), moveRight: () => t('Move down') };
