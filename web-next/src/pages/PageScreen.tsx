import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { api, type Me, type Page } from '../api';
import { t } from '../i18n';
import { follow, useTouch } from '../router';
import { readBody } from '../editor/body';
import type { Peer, SaveState } from '../editor/Editor';
import { Alert } from '../ui/Alert';
import { AvatarStack } from '../ui/Avatar';
import * as I from '../editor/icons';

// A page (spec 033, T036; mockup frames 2–5, owner's C1): a top bar with the
// way back to the list, the page's title, whether it is saved and who else is
// here, then the editor. Comments come in slice 6.
//
// The editor is its own chunk (T040): the page list never loads it.
const Editor = lazy(() => import('../editor/Editor'));

type User = NonNullable<Me['user']>;

export function PageScreen({ id, me }: { id: string; me: User }) {
  const [page, setPage] = useState<Page | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [error, setError] = useState('');
  // Bumped when the document was replaced from outside: load it again.
  const [nonce, setNonce] = useState(0);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [save, setSave] = useState<SaveState>('saved');
  const [saveError, setSaveError] = useState('');
  const touch = useTouch();

  useEffect(() => {
    let alive = true;
    // The tab's title is the page's while it is open, and the app's again
    // after (the list set none, so it kept the last page's title).
    const before = document.title;
    setPage(null);
    setError('');
    Promise.all([api.page(id), api.workspaces()])
      .then(([p, workspaces]) => {
        if (!alive) return;
        // A viewer is not shown an editable page whose saves the server
        // would refuse (web/'s rule). The server decides in the end.
        setCanEdit(workspaces.find((w) => w.id === p.workspaceId)?.role !== 'viewer');
        setPage(p);
        document.title = p.title || t('Untitled');
      })
      .catch(() => alive && setError(t('This page could not be loaded.')));
    return () => {
      alive = false;
      document.title = before;
    };
  }, [id, nonce]);

  const onReset = useCallback(() => setNonce((n) => n + 1), []);
  const shape = page ? readBody(page.content).shape : null;

  const people = [{ key: me.id, name: me.name || me.email, picture: me.avatar }, ...peers.map((p) => ({ key: p.id, name: p.name, picture: p.avatar }))];
  const saveLabel = save === 'saving' ? t('Saving…') : save === 'failed' ? t('Not saved') : t('Saved');
  return (
    <>
      <header className="sticky top-0 z-(--layer-sticky) border-b-(length:--border-width-hairline) border-border-default bg-surface-default">
        <div className="mx-auto flex max-w-page-width items-center gap-200 px-300 py-150">
          <a
            href="/"
            onClick={follow}
            className="inline-flex items-center gap-50 rounded-sm px-100 py-50 text-sm text-text-muted hover:bg-hover hover:text-text-default focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus focus-visible:outline-offset-(length:--focus-offset)"
          >
            <I.ChevronLeft />
            {t('Pages')}
          </a>
          <h1 className="mr-auto truncate font-mono text-lg font-button text-text-default">{page ? page.title || t('Untitled') : ''}</h1>
          {page && shape !== 'blocknote' && (
            <span role="status" className="text-sm whitespace-nowrap text-text-muted">
              {canEdit ? saveLabel : t('Can view')}
            </span>
          )}
          <AvatarStack
            // Read out with the names: the stack is one image to a screen reader.
            label={t('On this page: {names}', { names: people.map((p) => p.name).join(', ') })}
            people={people}
          />
        </div>
      </header>
      <main className="mx-auto flex max-w-page-width flex-col gap-300 px-400 py-400">
        {error && <Alert>{error}</Alert>}
        {saveError && <Alert>{saveError}</Alert>}
        {shape === 'blocknote' && (
          // An instance not converted (NIGARI_NEXT=1 without convert-blocks):
          // this editor cannot open the old shape, and saving the new one
          // would be refused. Say what to do instead (docs/decisions.md).
          <Alert>{t('This page is stored for the current editor. Stop nigari, run nigari convert-blocks, then start it again to open pages here.')}</Alert>
        )}
        {page && shape !== 'blocknote' && (
          <Suspense fallback={null}>
            <Editor
              key={`${page.id}-${nonce}`}
              page={page}
              me={{ id: me.id, name: me.name || me.email, avatar: me.avatar }}
              canEdit={canEdit}
              phone={touch}
              onReset={onReset}
              onPeers={setPeers}
              onSaveState={setSave}
              onError={(message) => {
                // The server refused the body's shape: an instance not
                // converted, on a page that was empty, so no refusal showed
                // before the editor opened. Stop typing here, or the text
                // would go on into a live document the current editor never
                // reads (what was refused is kept in the page's history).
                setSaveError(message);
                setCanEdit(false);
              }}
            />
          </Suspense>
        )}
      </main>
    </>
  );
}
