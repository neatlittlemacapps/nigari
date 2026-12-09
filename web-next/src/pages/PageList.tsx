import { useEffect, useState, type ReactNode } from 'react';
import { api, type PageMeta, type Workspace } from '../api';
import { t } from '../i18n';
import { formatRelative } from '../format';
import { follow, pagePath } from '../router';
import { Alert } from '../ui/Alert';
import { SymbolGlyph } from '../ui/IconPicker';

// The page list (spec 033, T036; mockup frame 1, owner's C2): every page the
// person can open, across their workspaces, newest change first, each with
// its workspace and when it last changed. The tree, search and the
// workspace switcher come with the screens (#1211); this list is what opens
// the editor until then.
//
// Documents only: a database opens in web/ until its screen exists, and a
// template is not a page in anybody's list (server/pages.go).

type Row = PageMeta & { workspace: string };

export function PageList({ footer }: { footer: ReactNode }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    Promise.all([api.pages(), api.workspaces()])
      .then(([pages, workspaces]) => {
        if (!alive) return;
        const names = new Map(workspaces.map((w: Workspace) => [w.id, w.name]));
        const docs = pages
          .filter((p) => p.type === 'doc' && !p.trashed && !p.isTemplate)
          .map((p) => ({ ...p, workspace: names.get(p.workspaceId) ?? '' }))
          // RFC 3339 times in UTC sort as text.
          .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
        setRows(docs);
      })
      .catch(() => alive && setError(t('The pages could not be loaded. Try again.')));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <main className="mx-auto flex max-w-page-width flex-col gap-300 px-400 py-600">
      <h1 className="font-mono text-xl font-button text-text-default">{t('Pages')}</h1>
      {error && <Alert>{error}</Alert>}
      {rows && rows.length === 0 && <p className="text-text-muted">{t('No pages yet. Pages made in the current frontend show up here.')}</p>}
      {rows && rows.length > 0 && (
        <ul aria-label={t('Pages')} className="flex flex-col">
          {rows.map((p) => (
            <li key={p.id} className="border-b-(length:--border-width-hairline) border-border-default">
              <a
                href={pagePath(p.id)}
                onClick={follow}
                className="flex flex-wrap items-baseline gap-x-300 gap-y-50 rounded-sm px-150 py-150 text-text-default hover:bg-hover focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus focus-visible:outline-offset-(length:--focus-offset)"
              >
                <span className="mr-auto flex items-center gap-100 text-lg">
                  {/* An icon page's icon is a reference ("lucide:Rocket"),
                      which was shown as text here (#1363). */}
                  {p.icon && (
                    <span aria-hidden="true" className="flex">
                      <SymbolGlyph value={p.icon} />
                    </span>
                  )}
                  {p.title || t('Untitled')}
                </span>
                <span className="text-sm text-text-muted">
                  {p.workspace && `${p.workspace} · `}
                  {formatRelative(p.updatedAt)}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {footer}
    </main>
  );
}
