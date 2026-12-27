import { useCallback, useEffect, useRef, useState } from 'react';
import { emptyAtOpen, visibleOnRowPage } from '../../../web/src/propertyRules';
import type { PropDef } from '../../../web/src/types';
import type { Page } from '../api';
import { plural, t } from '../i18n';
import { usePhone, useTouch } from '../router';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { PropertyList } from '../ui/PropertyList';
import { EditableValue, isEditable } from './EditableValue';
import { amend, change } from './unsent';
import { useRow, type Config } from './useDatabase';
import type { LoadedNames } from './useNames';
import { useProperties } from './useProperties';

// A row's properties on its page (spec 035, T022, FR-007): the table's editors
// between the title and the text, whichever way the page was opened. The
// database's properties and the names behind ids come from the caller: beside
// or over the table that is the table's own copy, on a page of its own
// RowPage's.
//
// Which properties a page shows is the database's choice (pageVisibility).
// What folds is decided once, as in web/: a value filled in or emptied while
// someone works on the page does not jump in or out of the fold.

export type RowPropertiesProps = {
  page: Page;
  canEdit: boolean;
  schema: readonly PropDef[];
  names: LoadedNames;
  addOption: Config['addOption'];
  /** The database it is a row of, and whether this person may change it. */
  database: { title: string; canEdit: boolean; changeSchema: Config['changeSchema'] };
  /** The row's name, whenever it changes: renamed in the table, or by
   *  somebody else. */
  onTitle: (title: string) => void;
};

export function RowProperties({ page, canEdit, schema, names, addOption, database: above, onTitle }: RowPropertiesProps) {
  const database = page.parentId!;
  const touch = useTouch();
  const phone = usePhone();
  const finger = touch || phone;
  const [said, setSaid] = useState('');
  const row = useRow(database, page.id, { title: page.title, props: page.props ?? {} }, setSaid);
  const { title, props } = row;
  useEffect(() => onTitle(title), [title, onTitle]);
  const [unfolded, setUnfolded] = useState(false);
  const [emptyAtStart] = useState(() => emptyAtOpen(schema, props));
  const { shown, folded } = visibleOnRowPage(schema, emptyAtStart);

  // The properties as they are now, for an editor that outlived its own.
  const known = useRef(schema);
  known.current = schema;
  const there = useCallback((prop: string) => {
    const found = known.current.some((p) => p.id === prop);
    if (!found) setSaid(t('This property is no longer there.'));
    return found;
  }, []);

  const box = useRef<HTMLDivElement>(null);
  const properties = useProperties({
    id: database,
    name: above.title || t('Untitled'),
    schema,
    names,
    changeSchema: above.changeSchema,
    place: 'rowPage',
    maySave: false,
    finger,
    onSay: setSaid,
    // The name that was pressed is gone: the focus stays in the list.
    onDeleted: () => requestAnimationFrame(() => document.activeElement === document.body && box.current?.querySelector('button')?.focus()),
  });

  const item = (p: PropDef) => ({
    key: p.id,
    label: p.name,
    value: (
      <EditableValue
        place={`${page.id} ${p.id}`}
        prop={p}
        value={props[p.id]}
        names={names}
        onChange={canEdit && isEditable(p) ? (next) => there(p.id) && change(database, page.id, p.id, next) : undefined}
        onAmend={(next) => there(p.id) && void amend(database, page.id, p.id, next)}
        onNewOption={addOption}
        onError={setSaid}
        finger={finger}
        empty={t('Empty')}
      />
    ),
  });

  // A database of names alone still has its messages: a refused name is said
  // here and nowhere else while the row is open.
  if (!schema.length && !said && !row.unsaved && !above.canEdit) return null;
  return (
    <div ref={box} className="flex flex-col gap-100">
      {said && (
        <div className="flex items-center gap-200">
          <Alert>{said}</Alert>
          <Button emphasis="low" size={finger ? 'finger' : 'sm'} onClick={() => setSaid('')}>
            {t('Dismiss')}
          </Button>
        </div>
      )}
      {row.unsaved && <Alert>{t('Not saved. It is sent again as soon as the server can be reached.')}</Alert>}
      {(schema.length > 0 || above.canEdit) && <PropertyList
        label={t('Properties')}
        items={shown.map(item)}
        folded={folded.map(item)}
        more={{ text: plural(folded.length, '{n} more property', '{n} more properties'), open: unfolded, onToggle: () => setUnfolded((on) => !on) }}
        finger={finger}
        menu={above.canEdit ? properties.menu : undefined}
        add={above.canEdit ? { text: t('Add a property'), open: properties.add } : undefined}
      />}
      {above.canEdit && properties.boxes}
    </div>
  );
}
