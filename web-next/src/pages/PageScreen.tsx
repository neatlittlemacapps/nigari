import { lazy, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, type Me, type Page } from '../api';
import { plural, t } from '../i18n';
import { useTouch } from '../router';
import { NotYet } from './NotYet';
import { readBody } from '../editor/body';
import type { Peer, SaveState } from '../editor/Editor';
import { Alert } from '../ui/Alert';
import { AvatarStack } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { OnDemand } from '../ui/OnDemand';
import * as I from '../editor/icons';
import type { CommentMarks } from '../editor/commentsContext';
import type { OutlineEntry } from '../comments/outline';
import { openCounts, useComments } from '../comments/useComments';

// A page (spec 033, T036; mockup frames 2–5, owner's C1): a top bar with the
// shell's ☰ or » (spec 034: the sidebar replaced the way back to the list), the page's title, whether it is saved and who else is
// here, then the editor. Comments (slice 6, C1): the top bar's Comments
// button opens a panel beside the page, a sheet on a phone (Comments.tsx).
//
// The editor is its own chunk (T040): the page list never loads it.
const Editor = lazy(() => import('../editor/Editor'));
// The comments panel too, once it is first opened.
const CommentsPanel = lazy(() => import('./Comments'));

type User = NonNullable<Me['user']>;

export function PageScreen({ id, me, lead }: { id: string; me: User; lead?: ReactNode }) {
  const [page, setPage] = useState<Page | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [error, setError] = useState('');
  // Bumped when the document was replaced from outside: load it again.
  const [nonce, setNonce] = useState(0);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [save, setSave] = useState<SaveState>('saved');
  const [saveError, setSaveError] = useState('');
  const touch = useTouch();
  const comments = useComments(id);
  const [panel, setPanel] = useState(false);
  // Kept once opened, so the sheet can play its closing and the chunk is
  // not asked for again.
  const [panelLoaded, setPanelLoaded] = useState(false);
  useEffect(() => {
    if (panel) setPanelLoaded(true);
  }, [panel]);
  // The group the panel's box is on: a block's id, '' for the page, null for
  // none (opened to read).
  const [focus, setFocus] = useState<string | null>(null);
  const [blocks, setBlocks] = useState<OutlineEntry[]>([]);
  // The editor reports its blocks on every change; the panel re-renders only
  // when their order or first lines changed, not on every keystroke elsewhere.
  const onOutline = useCallback(
    (next: OutlineEntry[]) =>
      setBlocks((prev) => (prev.length === next.length && prev.every((b, i) => b.id === next[i].id && b.text === next[i].text) ? prev : next)),
    [],
  );
  const counts = useMemo(() => openCounts(comments.list), [comments.list]);
  const marks = useMemo<CommentMarks>(
    () => ({
      counts,
      focus: panel ? focus : null,
      open: (blockId) => {
        setFocus(blockId);
        setPanel(true);
      },
    }),
    [counts, panel, focus],
  );
  const openCount = comments.list.filter((c) => !c.resolvedAt).length;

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
  // The editor's chunk did not arrive (#1465): no "Saved" and no comments
  // for a text that is not on screen (audit).
  const [editorFailed, setEditorFailed] = useState(false);
  const editing = !!page && shape !== 'blocknote' && !editorFailed;

  // A database opened by its address before the sidebar knew what it was:
  // its screen comes in a later version (FR-010).
  if (page?.type === 'collection') return <NotYet title={page.title} lead={lead} />;

  const people = [{ key: me.id, name: me.name || me.email, picture: me.avatar }, ...peers.map((p) => ({ key: p.id, name: p.name, picture: p.avatar }))];
  const saveLabel = save === 'saving' ? t('Saving…') : save === 'failed' ? t('Not saved') : t('Saved');
  return (
    <>
      <header className="sticky top-0 z-(--layer-sticky) border-b-(length:--border-width-hairline) border-border-default bg-surface-default">
        <div className="mx-auto flex h-comments-panel-top max-w-page-width items-center gap-200 px-300">
          {lead}
          <h1 className="mr-auto truncate font-mono text-lg font-button text-text-default">{page ? page.title || t('Untitled') : ''}</h1>
          {editing && (
            <span role="status" className="text-sm whitespace-nowrap text-text-muted">
              {canEdit ? saveLabel : t('Can view')}
            </span>
          )}
          <AvatarStack
            // Read out with the names: the stack is one image to a screen reader.
            label={t('On this page: {names}', { names: people.map((p) => p.name).join(', ') })}
            people={people}
          />
          {editing && (
            <Button
              emphasis="low"
              size="sm"
              pressed={panel}
              // The comment function's icon (menuIcons.tsx), named directly: the
              // table would bring every menu icon into the first load.
              icon={<I.CommentIcon />}
              aria-label={openCount > 0 ? plural(openCount, 'Comments, {n} open', 'Comments, {n} open') : t('Comments')}
              onClick={() => {
                if (panel) setPanel(false);
                else {
                  // From the top bar, the page's own box (web/'s rule); on a
                  // phone not focused, which would raise the keyboard over
                  // the comments the sheet was opened to read (audit).
                  setFocus(canEdit && !touch ? '' : null);
                  setPanel(true);
                }
              }}
            >
              {/* The count alone on a phone: the word took the title's room
                  ("Launch p…" at 390 px, audit). */}
              {touch ? (openCount > 0 ? String(openCount) : null) : openCount > 0 ? `${t('Comments')} ${openCount}` : t('Comments')}
            </Button>
          )}
        </div>
      </header>
      {/* The panel takes its width from the page on a desktop (C1), and a
          block's mark stands right of the block, in the page's gutter (C3). */}
      <div data-panel={(panel && !touch) || undefined} className="data-panel:pr-comments-panel-width">
      <main data-touch={touch || undefined} className="mx-auto flex max-w-page-width flex-col gap-300 px-comments-panel-page-gutter py-400 data-touch:pl-400">
        {error && <Alert>{error}</Alert>}
        {saveError && <Alert>{saveError}</Alert>}
        {shape === 'blocknote' && (
          // An instance not converted (NIGARI_NEXT=1 without convert-blocks):
          // this editor cannot open the old shape, and saving the new one
          // would be refused. Say what to do instead (docs/decisions.md).
          <Alert>{t('This page is stored for the current editor. Stop nigari, run nigari convert-blocks, then start it again to open pages here.')}</Alert>
        )}
        {page && shape !== 'blocknote' && (
          // A chunk that did not arrive says so where the page would be
          // (#1465), rather than blanking the app.
          <OnDemand failed={<Alert>{t('The editor could not be loaded. Reload the page and try again.')}</Alert>} onFailed={() => setEditorFailed(true)}>
            <Editor
              key={`${page.id}-${nonce}`}
              page={page}
              me={{ id: me.id, name: me.name || me.email, avatar: me.avatar }}
              canEdit={canEdit}
              phone={touch}
              onReset={onReset}
              onPeers={setPeers}
              onSaveState={setSave}
              comments={marks}
              onOutline={onOutline}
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
          </OnDemand>
        )}
      </main>
      </div>
      {page && shape !== 'blocknote' && panelLoaded && (
        <OnDemand
          onFailed={() => {
            setPanel(false);
            // Unmounted, so the next press tries again and says so again.
            setPanelLoaded(false);
            setError(t('Comments could not be loaded. Reload the page and try again.'));
          }}
        >
        <CommentsPanel
          pageId={page.id}
          me={{ id: me.id, name: me.name || me.email, avatar: me.avatar }}
          list={comments.list}
          reload={comments.reload}
          blocks={blocks}
          canWrite={canEdit}
          open={panel}
          sheet={touch}
          focus={focus}
          onFocus={setFocus}
          onClose={() => setPanel(false)}
        />
        </OnDemand>
      )}
    </>
  );
}
