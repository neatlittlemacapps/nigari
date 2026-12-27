import { useCallback, useEffect, useState } from 'react';
import type { PropDef } from '../../../web/src/types';
import { api, ApiError, type Page } from '../api';
import { t } from '../i18n';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { RowProperties } from './RowProperties';
import { useConfig } from './useDatabase';
import { useNames } from './useNames';

// A row's properties on a page of its own (spec 035, T022): it reads the
// database's properties itself, as no table is there to have them. Its own
// chunk (Shell.tsx), so a document in the page list never loads it.

const NONE: PropDef[] = [];

export type RowPageProps = {
  page: Page;
  canEdit: boolean;
  onTitle: (title: string) => void;
  /** The page list holds what this page is in, and it is a database. The list
   *  leaves out templates and what is under them, and it can fail to load:
   *  then the page above is asked what it is (code review: such a row showed
   *  its text alone, and nothing said so). */
  listed: boolean;
  /** The database's name, where the page list has it. */
  databaseTitle?: string;
};

export default function RowPage({ listed, databaseTitle, ...row }: RowPageProps) {
  const above = row.page.parentId!;
  const [is, setIs] = useState<'database' | 'other' | 'unknown' | null>(listed ? 'database' : null);
  const [asked, setAsked] = useState('');
  const ask = useCallback(() => {
    let alive = true;
    api.page(above).then(
      (p) => {
        if (!alive) return;
        setAsked(p.title);
        setIs(p.type === 'collection' ? 'database' : 'other');
      },
      // Not theirs to see: this page was shared by itself.
      (e) => alive && setIs(e instanceof ApiError && [403, 404].includes(e.status) ? 'other' : 'unknown'),
    );
    return () => void (alive = false);
  }, [above]);
  useEffect(() => {
    if (!listed) return ask();
    setIs('database');
  }, [listed, ask]);
  if (is === 'database') return <Properties {...row} databaseTitle={databaseTitle ?? asked} />;
  return is === 'unknown' ? <Failed again={ask} /> : null;
}

function Properties({ page, canEdit, databaseTitle = '', onTitle }: Omit<RowPageProps, 'listed'>) {
  const { config, failed, reload, addOption, changeSchema } = useConfig(page.parentId!);
  const names = useNames(config?.schema ?? NONE);
  if (config) return <RowProperties page={page} canEdit={canEdit} schema={config.schema} names={names} addOption={addOption} database={{ title: databaseTitle, canEdit, changeSchema }} onTitle={onTitle} />;
  return failed ? <Failed again={reload} /> : null;
}

const Failed = ({ again }: { again: () => void }) => (
  <div className="flex items-center gap-200">
    <Alert>{t('The properties could not be loaded.')}</Alert>
    <Button size="sm" onClick={again}>
      {t('Try again')}
    </Button>
  </div>
);
