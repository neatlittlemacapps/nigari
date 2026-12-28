import { useEffect, useState, type ReactNode } from 'react';
import { readViewId, setUiAccount, writeViewId } from '../../../web/src/pageUiState';
import { viewScope } from '../../../web/src/viewState';
import { useDatabaseHost } from '../database/host';
import { RowProperties } from '../database/RowProperties';
import { useConfig } from '../database/useDatabase';
import { useDatabaseTable } from '../database/useDatabaseTable';
import { t } from '../i18n';
import { TopBar } from '../shell/TopBar';
import { Tabs } from '../ui/Tabs';
import { LineEditor } from '../ui/ValueEditor';
import RowPeek from './RowPeek';

// A database's own screen (spec 035, slice 3, T012, T016, T017): its name, its
// views, and the open one as a table whose values are edited in place
// (useDatabaseTable.tsx, which a document's databases share). Its own chunk
// (Shell.tsx): reading a document never loads it (SC-006).

export type DatabaseScreenProps = {
  id: string;
  title: string;
  canEdit: boolean;
  lead?: ReactNode;
  /** Just made, with no row in the tree to type its name in: the heading is
   *  the field. `onNamed`: what was typed, or null when it was left. */
  naming?: boolean;
  onNamed?: (title: string | null) => void;
};

export default function DatabaseScreen({ id, title, canEdit, lead, naming, onNamed }: DatabaseScreenProps) {
  const { me } = useDatabaseHost();
  const name = title || t('Untitled');
  const source = useConfig(id);
  // The last open view is this person's, in this browser.
  const [chosen, setChosen] = useState(() => {
    setUiAccount(me.id);
    return readViewId(id);
  });
  const table = useDatabaseTable({
    id,
    name,
    source,
    chosen,
    onPick: (next) => {
      setChosen(next);
      writeViewId(id, next);
    },
    scopeOf: viewScope,
    canEdit,
    canEditViews: canEdit,
  });
  const { views, view, phone, toolbar, filterBar, messages, body } = table;

  useEffect(() => {
    // The tab's title is the database's while it is open.
    const before = document.title;
    document.title = name;
    return () => void (document.title = before);
  }, [name]);

  const heading = naming && onNamed && <LineEditor kind="name" label={t('Title')} value={title} finger={phone} onSave={onNamed} onClose={() => onNamed(null)} />;
  const boxes = (
    <>
      {table.boxes}
      <RowPeek
        page={id}
        properties={(page, canEditRow, onTitle) =>
          // The table's own properties and names: nothing is asked twice.
          page.parentId === id && source.config ? (
            <RowProperties page={page} canEdit={canEditRow} schema={source.config.schema} names={table.names} addOption={source.addOption} database={{ title: name, canEdit, changeSchema: source.changeSchema }} onTitle={onTitle} />
          ) : undefined
        }
      />
    </>
  );
  if (phone) {
    return (
      <>
        <TopBar lead={lead} title={name} field={heading || undefined} />
        {messages && <div className="sticky top-comments-panel-top z-(--layer-sticky) px-400">{messages}</div>}
        <main className="flex flex-col gap-200 py-200">
          <div className="flex items-center justify-between gap-200 px-400">
            {table.viewButton}
            {toolbar}
          </div>
          {filterBar}
          {body}
        </main>
        {boxes}
      </>
    );
  }
  return (
    <>
      <main className="flex flex-col gap-300 px-400 py-400">
        <div className="flex items-center gap-200">
          {lead}
          {heading || <h1 className="m-0 min-w-0 truncate font-mono text-xl font-button text-text-default">{name}</h1>}
        </div>
        {messages && <div className="sticky top-0 z-(--layer-sticky)">{messages}</div>}
        {views && view && (
          <Tabs label={t('Views')} items={views.map((v) => ({ value: v.id, label: v.name }))} value={view.id} onValueChange={table.pickView} {...table.tabs} end={toolbar}>
            <div className="flex flex-col gap-100">
              {filterBar}
              {body}
            </div>
          </Tabs>
        )}
      </main>
      {boxes}
    </>
  );
}
