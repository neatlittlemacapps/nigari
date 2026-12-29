import { useRef, useState, type ReactNode } from 'react';
import { applyPropertyChange, addPropertyNamed, duplicateProperty, retypeProperty } from '../../../web/src/propertyRules';
import type { PropDef, PropType } from '../../../web/src/types';
import { propertyMenu, type PropertyAction, type PropertyPlace } from '../actions/property';
import { api } from '../api';
import { MenuIcon } from '../editor/menuIcons';
import { formatNumber } from '../format';
import { plural, t } from '../i18n';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Menu, MenuItem, MenuSeparator, MenuSubmenu } from '../ui/Menu';
import { PanelAction, PanelSection, PLUS, SelectSetting, Setting } from '../ui/PanelParts';
import { SortList } from '../ui/SortList';
import { ChoiceEditor, EditorPanel, SavedField } from '../ui/ValueEditor';
import { OptionSettings, optionStays, PropertySettings, selectLabels, sortLabels, withoutOption, type ChangeProp } from './PropertySettings';
import { hidesValues, statusNames, TYPE_ORDER, TypeIcon, typeName } from './propertyTypes';
import { reason } from './unsent';
import type { Config } from './useDatabase';
import { useMenu } from './useMenu';
import type { LoadedNames } from './useNames';

// Changing a database's properties (spec 035, T039 to T041, FR-016; the
// properties mockup): one panel, in steps. It lists them all, opens one and an
// option of it, and makes a new one; a column's heading and a name on a row's
// page have the menu (actions/property.ts) and open the same panel at the
// property. Every change is saved at once, with no Save button. What cannot be
// taken back, or hides values, asks first and names property and database.
//
// Only somebody who may change the database gets any of it (FR-018).

export type PropertiesOptions = {
  /** The database's. */
  id: string;
  name: string;
  schema: readonly PropDef[];
  names: LoadedNames;
  changeSchema: Config['changeSchema'];
  place: Exclude<PropertyPlace, 'panel'>;
  /** May change the view for everyone. */
  maySave: boolean;
  /** The view's calculations of a property, for its heading's menu; null for
   *  one that has none. */
  calculations?: (p: PropDef, close: () => void) => ReactNode;
  /** Its column's place in the view, for its heading's menu. */
  arrange?: { can: (prop: string, by: -1 | 1) => boolean; move: (prop: string, by: -1 | 1) => void; hide: (prop: string) => void };
  /** From inside a document (FR-015a): changing anything asks first, once each
   *  time the panel or a menu opens. */
  confirmFirst?: boolean;
  /** On a phone: a sheet, every line 44px high. */
  finger: boolean;
  /** What went wrong while the panel is closed. */
  onSay: (text: string) => void;
  /** A property was taken away from a menu, and its name with it. */
  onDeleted?: () => void;
};

type Step = { at: 'all' } | { at: 'new' } | { at: 'property'; id: string } | { at: 'rename'; id: string } | { at: 'option'; id: string; option: string };
type Question = { title: string; body: string; confirm: string; destructive: boolean; run: () => void; /** Answered Cancel. */ no?: () => void };

/** What a property's id is made from: rows keep a deleted one's values, so an
 *  id must not come back. */
export const neverUsed = (type: PropType) => `${type}-${Math.random().toString(36).slice(2, 8)}`;

const stepKey = (s: Step) => Object.values(s).join(' ');

export type Properties = {
  /** The toolbar's. */
  button: ReactNode;
  /** The menu of a heading or a name. */
  menu: { hint: string; open: (prop: string, at: HTMLElement) => void };
  /** A new property, from a + somewhere. */
  add: (at: HTMLElement) => void;
  /** For another change to the properties, made elsewhere: asks where that is
   *  due, and answers whether to go on. */
  askFirst: () => Promise<boolean>;
  boxes: ReactNode;
};

export function useProperties({ id, name, schema, names, changeSchema, place, maySave, confirmFirst = false, calculations, arrange, finger, onSay, onDeleted }: PropertiesOptions): Properties {
  const from = useRef<HTMLElement | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [path, setPath] = useState<Step[]>([]);
  const [open, setOpen] = useState(false);
  // The step just gone back from: the focus belongs on what opened it.
  const [left, setLeft] = useState<Step>();
  const [said, setSaid] = useState('');
  const [question, setQuestion] = useState<Question | null>(null);
  const menu = useMenu<string>();
  const byId = (prop: string) => schema.find((p) => p.id === prop);
  const now = useRef({ open });
  now.current = { open };

  // ---- Asked first, from inside a document ----
  const agreed = useRef(false);
  // A field left by a press on another control is two changes: one question.
  const asking = useRef<Promise<boolean> | null>(null);
  // Drawn anew after a No, with what is stored.
  const [turn, setTurn] = useState(0);
  const refused = useRef(false);
  const inner = useRef<HTMLDivElement>(null);
  const allow = (): Promise<boolean> => {
    if (!confirmFirst || agreed.current) return Promise.resolve(true);
    asking.current ??= new Promise<boolean>((answer) =>
      setQuestion({
        title: t('Change the properties of {database}?', { database: name }),
        body: everywhere(),
        confirm: t('Change properties'),
        destructive: false,
        run: () => answer(true),
        // Together with the question's closing, which then finds the new field;
        // and before the answer, so that the old field, which saves what was
        // typed in it as it goes, still gets this same No.
        no: () => {
          refused.current = true;
          setTurn((n) => n + 1);
          answer(false);
        },
      }),
    ).then((yes) => {
      asking.current = null;
      return yes;
    });
    return asking.current;
  };
  /** Before another question, which may come after a wait: the one on the screen
   *  is answered first. Drawn over it, it was never answered, and every later
   *  change waited for that. */
  const cleared = () => asking.current ?? Promise.resolve(true);
  /** Its own question says it too, and is the only one. */
  const saidIn = (body: string) => (confirmFirst && !agreed.current ? `${body} ${everywhere()}` : body);

  const show = (at: HTMLElement, ...steps: Step[]) => {
    agreed.current = false;
    from.current = at;
    setSaid('');
    setLeft(undefined);
    setPath(steps);
    setOpen(true);
  };
  const go = (next: Step) => {
    setSaid('');
    setLeft(undefined);
    setPath((cur) => [...cur, next]);
  };
  const back = () => {
    setSaid('');
    setLeft(path[path.length - 1]);
    if (path.length > 1) setPath(path.slice(0, -1));
    else setOpen(false);
  };
  /** Beside what is being done: in the panel while it is there. */
  const say = (text: string) => (now.current.open ? setSaid(text) : onSay(text));

  /** Saves; false when it was refused, which is said. */
  const save = async (change: (schema: PropDef[]) => PropDef[], atOnce = false): Promise<boolean> => {
    setSaid('');
    if (confirmFirst && !(await allow())) return false;
    try {
      await changeSchema(change, atOnce);
      return true;
    } catch (err) {
      say(reason(err));
      return false;
    }
  };
  const changer =
    (prop: string): ChangeProp =>
    (change) =>
      void save((all) => all.map((p) => (p.id === prop ? change(p) : p)), true);

  // ---- What can be done to a property ----

  // One at a time: the list of types stays until the server has answered, and
  // a second press on it would add a second property.
  const making = useRef(false);
  const once = async (make: () => Promise<void>) => {
    if (making.current) return;
    making.current = true;
    await make();
    making.current = false;
  };
  const add = (type: PropType) => once(async () => {
    let made = '';
    const ok = await save((all) => {
      // Two of one name are hard to tell apart: "Text", then "Text 2".
      const first = typeName(type);
      let called = first;
      for (let n = 2; all.some((p) => p.name === called); n++) called = `${first} ${n}`;
      const next = addPropertyNamed(all, type, called, statusNames, neverUsed(type));
      made = next[next.length - 1].id;
      return next;
    });
    // In place of the list of types: back goes to where that was opened.
    if (ok) setPath((cur) => (cur[cur.length - 1]?.at === 'new' ? [...cur.slice(0, -1), { at: 'property', id: made }] : cur));
  });
  const duplicate = (p: PropDef) => once(async () => {
    const known = new Set(schema.map((x) => x.id));
    let made: string | undefined;
    const ok = await save((all) => {
      const next = duplicateProperty(all, p.id, t('Copy of {name}', { name: p.name }), neverUsed(p.type));
      made = next.find((x) => !known.has(x.id))?.id;
      return next;
    });
    if (ok && made && now.current.open) setPath((cur) => [...cur.slice(0, -1), { at: 'property', id: made! }]);
  });
  const remove = async (p: PropDef) => {
    let body = t('It will be removed from all views.');
    if (p.type === 'relation' && p.relationCollection) {
      // Its other side shows nothing once the links are gone.
      const other = await api.page(p.relationCollection).then(
        (x) => x.title || t('Untitled'),
        () => undefined,
      );
      if (other) body += ` ${t('Its links to rows of “{database}” go with it.', { database: other })}`;
    }
    if (!(await cleared())) return;
    setQuestion({
      title: t('Delete “{property}” from “{database}”?', { property: p.name, database: name }),
      body: saidIn(body),
      confirm: t('Delete property'),
      destructive: true,
      run: async () => {
        const inside = now.current.open;
        if (!(await save((all) => all.filter((x) => x.id !== p.id)))) return;
        if (!inside) onDeleted?.();
        else if (path.length > 1) setPath(path.slice(0, -1));
        else setOpen(false);
      },
    });
  };
  const retype = async (p: PropDef, type: PropType) => {
    const change = () => void save((all) => all.map((x) => (x.id === p.id ? retypeProperty(x, type, statusNames) : x)));
    if (!hidesValues(p.type, type)) return change();
    // Not asked over a property nobody has filled in yet.
    const rows = await api.rows(id, [{ property: p.id, op: 'is_not_empty', value: '' }], null, 1).then(
      (got) => got.total,
      () => null,
    );
    if (rows === 0) return change();
    if (!(await cleared())) return;
    const kept = t('The values are kept, and show again when you change the type back.');
    setQuestion({
      title: t('Change “{property}” in “{database}” to {type}?', { property: p.name, database: name, type: typeName(type) }),
      body: saidIn(`${rows === null ? t('Values it has now may no longer show.') : plural(rows, '{n} row has a value that may no longer show.', '{n} rows have a value that may no longer show.')} ${kept}`),
      confirm: t('Change type'),
      destructive: false,
      run: change,
    });
  };
  const removeOption = (p: PropDef, option: string) => {
    const why = optionStays(p, option);
    if (why) return setSaid(why);
    setQuestion({
      title: t('Delete option “{name}”?', { name: p.options?.find((o) => o.id === option)?.name ?? '' }),
      body: saidIn(t('Existing selections are not cleared.')),
      confirm: t('Delete option'),
      destructive: true,
      run: () => {
        changer(p.id)((x) => withoutOption(x, option));
        setPath((cur) => cur.slice(0, -1));
      },
    });
  };

  // ---- The panel's steps ----

  const step: Step = path[path.length - 1] ?? { at: 'all' };
  const prop = 'id' in step ? byId(step.id) : undefined;
  const option = step.at === 'option' ? prop?.options?.find((o) => o.id === step.option) : undefined;
  const lost = ('id' in step && !prop) || (step.at === 'option' && !option);
  const leftAt = left && ('option' in left ? left.option : 'id' in left ? left.id : undefined);

  const nameField = (p: PropDef, onEnter?: () => void) => (
    <SavedField
      // Another property's, or a new one's: its own field.
      key={p.id}
      first
      label={t('Property name')}
      value={p.name}
      finger={finger}
      refuse={(text) => (text ? undefined : t('Enter a name.'))}
      onSave={(text) => changer(p.id)((x) => ({ ...x, name: text }))}
      onEnter={onEnter}
    />
  );
  const types = TYPE_ORDER.map((type) => ({ key: type, text: typeName(type) }));

  let title = t('Properties');
  let body: ReactNode = null;
  let foot: ReactNode = null;
  if (lost) {
    // Deleted meanwhile, here or by somebody else.
    title = t('Edit property');
    body = <p className="m-0 px-150 py-100 text-sm text-text-muted">{t('This property is no longer there.')}</p>;
  } else if (step.at === 'all') {
    body = schema.length ? (
      <SortList
        label={t('Properties')}
        groups={[
          {
            key: 'all',
            entries: schema.map((p) => ({
              key: p.id,
              name: p.name,
              detail: typeName(p.type),
              content: (
                <>
                  <TypeIcon type={p.type} />
                  <span title={p.name} className="truncate">
                    {p.name}
                  </span>
                </>
              ),
            })),
          },
        ]}
        finger={finger}
        labels={sortLabels()}
        returnTo={leftAt}
        onOpen={(id) => go({ at: 'property', id })}
        onMove={(prop, _, index) => {
          // After whichever it lands behind, also when others came or went.
          const others = schema.filter((p) => p.id !== prop);
          const behind = others[index - 1]?.id;
          void save((all) => {
            const own = all.find((p) => p.id === prop);
            if (!own) return all;
            const rest = all.filter((p) => p.id !== prop);
            const at = behind === undefined ? 0 : rest.findIndex((p) => p.id === behind) + 1 || rest.length;
            return [...rest.slice(0, at), own, ...rest.slice(at)];
          }, true);
        }}
      />
    ) : (
      <p className="m-0 px-150 py-100 text-sm text-text-muted">{t('No properties yet.')}</p>
    );
    foot = <PanelAction icon={PLUS} label={t('New property')} finger={finger} returned={left?.at === 'new'} onClick={() => go({ at: 'new' })} />;
  } else if (step.at === 'new') {
    title = t('New property');
    body = (
      <ChoiceEditor
        label={t('Type')}
        finger={finger}
        multiple={false}
        searchLabel={t('Search a type…')}
        empty={t('No such type.')}
        more={(n) => formatNumber(n)}
        groups={[
          {
            choices: types.map((x) => ({
              ...x,
              checked: false,
              content: (
                <span className="flex min-w-0 items-center gap-200">
                  <TypeIcon type={x.key} />
                  {x.text}
                </span>
              ),
            })),
          },
        ]}
        onPick={(type) => void add(type as PropType)}
      />
    );
  } else if (step.at === 'rename') {
    title = t('Rename');
    body = <PanelSection>{nameField(prop!, () => setOpen(false))}</PanelSection>;
  } else if (step.at === 'property') {
    const p = prop!;
    title = t('Edit property');
    body = (
      <>
        <PanelSection>
          {nameField(p)}
          <Setting label={t('Type')} finger={finger}>
            <SelectSetting label={t('Type')} choices={types} value={[p.type]} placeholder={p.type} finger={finger} labels={selectLabels()} onPick={(type) => void retype(p, type as PropType)} />
          </Setting>
        </PanelSection>
        <PropertySettings key={p.type} p={p} schema={schema} names={names} finger={finger} change={changer(p.id)} onOpen={(option) => go({ at: 'option', id: p.id, option })} returnTo={leftAt} onSay={setSaid} />
      </>
    );
    foot = propertyMenu('panel', true, maySave)
      .flat()
      .map((a) => <PanelAction key={a.id} icon={<MenuIcon fn={a.fn} />} label={LABELS[a.id]()} tone={a.id === 'delete' ? 'danger' : 'default'} finger={finger} onClick={() => void (a.id === 'delete' ? remove(p) : duplicate(p))} />);
  } else {
    title = t('Edit option');
    body = <OptionSettings key={option!.id} p={prop!} option={option!} finger={finger} change={changer(prop!.id)} onSay={setSaid} />;
    foot = <PanelAction icon={<MenuIcon fn="delete" />} label={t('Delete option')} tone="danger" finger={finger} onClick={() => removeOption(prop!, option!.id)} />;
  }

  const ask = (
    <ConfirmDialog
      open={!!question}
      title={question?.title ?? ''}
      body={question?.body}
      confirmLabel={question?.confirm ?? ''}
      cancelLabel={t('Cancel')}
      destructive={question?.destructive}
      touch={finger}
      onCancel={() => {
        setQuestion(null);
        question?.no?.();
      }}
      // After a No the field that had the focus is another. Left to itself the
      // focus went into the text around, and the next key with it.
      returnTo={() => {
        const anew = refused.current;
        refused.current = false;
        return (anew && inner.current?.querySelector<HTMLElement>('input, button')) || null;
      }}
      onConfirm={() => {
        setQuestion(null);
        // Every question here says what it reaches: not asked again for what
        // it is about, nor while the panel stays open.
        agreed.current = true;
        question?.run();
      }}
    />
  );
  const panel = (
    <EditorPanel
      open={open}
      onClose={() => setOpen(false)}
      from={from}
      sheet={finger}
      label={title}
      doneLabel={t('Done')}
      step={stepKey(step)}
      head={{ detail: step.at === 'all' ? name : undefined, back: path.length > 1 ? { label: t('Back'), onBack: back } : undefined }}
      foot={foot}
    >
      {said && (
        <div className="flex px-150 pb-100">
          <Alert>{said}</Alert>
        </div>
      )}
      <div key={turn} ref={inner} className="contents">
        {body}
      </div>
      {/* Inside the panel, so a press in the question is not one outside it. */}
      {ask}
    </EditorPanel>
  );

  // ---- The menu ----

  const at = useRef<HTMLElement | null>(null);
  const picked = menu.for ? byId(menu.for) : undefined;
  /** For what may ask: once the menu is gone, or its going takes the focus out
   *  of the question; and from where the question gives it back. */
  const closed = (then: () => void) =>
    menu.close(() => {
      at.current?.focus();
      then();
    });
  const run = (a: PropertyAction, p: PropDef) => {
    if (a.id === 'rename') menu.close(() => at.current && show(at.current, { at: 'rename', id: p.id }));
    else if (a.id === 'editProperty') menu.close(() => at.current && show(at.current, { at: 'property', id: p.id }));
    else if (a.id === 'delete') closed(() => void remove(p));
    else if (a.id === 'duplicate') closed(() => void duplicate(p));
    else if (a.id === 'hideInView') {
      // The focus goes to a neighbour: its own heading leaves.
      const own = at.current;
      const heads = [...(own?.parentElement?.querySelectorAll<HTMLElement>('[data-column]') ?? [])];
      const index = own ? heads.indexOf(own) : -1;
      const next = heads[index + 1] ?? heads[index - 1];
      menu.close(() => next?.focus());
      arrange?.hide(p.id);
    } else {
      menu.close();
      arrange?.move(p.id, by(a));
    }
  };
  const by = (a: PropertyAction) => (a.id === 'moveLeft' ? -1 : 1);
  const item = (a: PropertyAction, p: PropDef) => {
    if (a.id === 'calculate') {
      const choices = calculations?.(p, () => menu.close());
      return choices ? (
        <MenuSubmenu key={a.id} id={a.id} icon={<MenuIcon fn={a.fn} />} label={LABELS[a.id]()}>
          {choices}
        </MenuSubmenu>
      ) : null;
    }
    if (a.id === 'rowPageVisibility') {
      return (
        <MenuSubmenu key={a.id} id={a.id} icon={<MenuIcon fn={a.fn} />} label={LABELS[a.id]()}>
          {VISIBILITY.map(({ value, label }) => (
            <MenuItem
              key={value ?? 'show'}
              icon={null}
              label={label()}
              checked={p.pageVisibility === value}
              onClick={() => closed(() => void save((all) => applyPropertyChange(all, p.id, { pageVisibility: value }), true))}
            />
          ))}
        </MenuSubmenu>
      );
    }
    return <MenuItem key={a.id} icon={<MenuIcon fn={a.fn} />} label={LABELS[a.id]()} danger={a.id === 'delete'} disabled={(a.id === 'moveLeft' || a.id === 'moveRight') && !arrange?.can(p.id, by(a))} onClick={() => run(a, p)} />;
  };
  const menuBox = (
    <Menu {...menu.menu} sheet={finger} label={picked ? t('{name}: property actions', { name: picked.name }) : t('Properties')} title={picked?.name} backLabel={t('Back')}>
      {picked &&
        propertyMenu(place, true, maySave).map((section, i) => [i > 0 && <MenuSeparator key={`line ${i}`} />, ...section.map((a) => item(a, picked))])}
    </Menu>
  );

  const listed = open && path[0]?.at === 'all';
  return {
    button: (
      <Button
        ref={button}
        emphasis="low"
        tone={listed ? 'primary' : 'neutral'}
        size={finger ? 'finger' : 'sm'}
        icon={<MenuIcon fn="editProperty" />}
        aria-haspopup="dialog"
        aria-expanded={listed}
        onClick={() => button.current && show(button.current, { at: 'all' })}
        {...(finger ? { label: t('Properties') } : { children: t('Properties') })}
      />
    ),
    menu: {
      hint: t('Property actions'),
      open: (prop, el) => {
        agreed.current = false;
        at.current = el;
        menu.show(prop, el);
      },
    },
    add: (el) => show(el, { at: 'new' }),
    askFirst: () => {
      agreed.current = false;
      return allow();
    },
    boxes: (
      <>
        {menuBox}
        {panel}
        {!open && ask}
      </>
    ),
  };
}

const everywhere = () => t('This changes the database and every view of it, everywhere.');

const LABELS: Record<PropertyAction['id'], () => string> = {
  rename: () => t('Rename'),
  editProperty: () => t('Edit property'),
  calculate: () => t('Calculate'),
  moveLeft: () => t('Move left'),
  moveRight: () => t('Move right'),
  hideInView: () => t('Hide in this view'),
  rowPageVisibility: () => t('On row pages'),
  duplicate: () => t('Duplicate property'),
  delete: () => t('Delete property'),
};

const VISIBILITY: { value: PropDef['pageVisibility']; label: () => string }[] = [
  { value: undefined, label: () => t('Always show') },
  { value: 'hide_empty', label: () => t('Hide when empty') },
  { value: 'hide', label: () => t('Always hide') },
];
