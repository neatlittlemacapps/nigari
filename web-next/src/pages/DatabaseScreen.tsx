import { useEffect, useRef, useState, type ReactNode } from 'react';
import { readViewId, setUiAccount, writeViewId } from '../../../web/src/pageUiState';
import { viewScope } from '../../../web/src/viewState';
import { useDatabaseHost } from '../database/host';
import { RowProperties } from '../database/RowProperties';
import { useConfig } from '../database/useDatabase';
import { useDatabaseTable } from '../database/useDatabaseTable';
import type { PageMeta } from '../api';
import { t } from '../i18n';
import { TopBar } from '../shell/TopBar';
import { Tabs } from '../ui/Tabs';
import { PageActions } from './PageActions';
import { PageCover, PageHead } from './PageHead';
import { PagePath } from './PagePath';
import RowPeek from './RowPeek';
import { usePageHead } from './usePageHead';
import { usePageSettings } from './usePageSettings';

// A database's own screen (spec 035, slice 3, T012, T016, T017): its head, its
// views, and the open one as a table whose values are edited in place
// (useDatabaseTable.tsx, which a document's databases share). Its own chunk
// (Shell.tsx): reading a document never loads it (SC-006).

export type DatabaseScreenProps = {
  /** As the page list has it, or as it was read. */
  page: PageMeta;
  canEdit: boolean;
  lead?: ReactNode;
  /** Just made, with no row in the tree to type its name in: its title takes
   *  the focus. */
  naming?: boolean;
  onNamed?: () => void;
};

export default function DatabaseScreen({ page, canEdit, lead, naming, onNamed }: DatabaseScreenProps) {
  const { id } = page;
  // As it was when the screen opened; what changes since, the head follows.
  const [opened] = useState(page);
  const head = usePageHead(id, opened);
  const settings = usePageSettings(id, opened, head.say);
  const { title } = head;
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

  const main = useRef<HTMLElement>(null);
  const viewButton = useRef<HTMLDivElement>(null);
  const bar = <TopBar lead={lead} wide path={<PagePath page={page} title={title} icon={head.icon} />} end={<PageActions page={page} title={title} canEdit={canEdit} head={head} settings={settings} />} />;
  const top = (
    <PageHead
      head={head}
      canEdit={canEdit}
      level={1}
      isPrivate={settings.private}
      shared={settings.shared}
      naming={naming}
      onNamed={onNamed}
      // Its views are what comes after the title: the open one's tab, or on a
      // phone the button that names it.
      onEnter={() => (main.current?.querySelector<HTMLElement>('[role=tab][aria-selected=true]') ?? viewButton.current?.querySelector('button'))?.focus()}
    />
  );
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
        {bar}
        {messages && <div className="sticky top-comments-panel-top z-(--layer-sticky) px-400">{messages}</div>}
        <main ref={main} className="flex flex-col gap-200 pb-200">
          <PageCover head={head} canEdit={canEdit} />
          <div className="px-400 py-200">{top}</div>
          <div className="flex items-center justify-between gap-200 px-400">
            <div ref={viewButton} className="flex min-w-0">
              {table.viewButton}
            </div>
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
      {bar}
      <main ref={main}>
        <PageCover head={head} canEdit={canEdit} />
        <div className="flex flex-col gap-300 px-400 py-400">
          {top}
          {messages && <div className="sticky top-comments-panel-top z-(--layer-sticky)">{messages}</div>}
          {views && view && (
            <Tabs label={t('Views')} items={views.map((v) => ({ value: v.id, label: v.name }))} value={view.id} onValueChange={table.pickView} {...table.tabs} end={toolbar}>
              <div className="flex flex-col gap-100">
                {filterBar}
                {body}
              </div>
            </Tabs>
          )}
        </div>
      </main>
      {boxes}
    </>
  );
}
