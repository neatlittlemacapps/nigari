import { lazy, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, type Me, type Page } from '../api';
import { plural, t } from '../i18n';
import { useTouch } from '../router';
import { readBody } from '../editor/body';
import type { Peer, SaveState } from '../editor/Editor';
import { Alert } from '../ui/Alert';
import { AvatarStack } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { OnDemand } from '../ui/OnDemand';
import { PageActions } from './PageActions';
import { PageCover, PageHead } from './PageHead';
import { PagePath } from './PagePath';
import { headConfirmed } from './unsavedHead';
import { usePageHead } from './usePageHead';
import { usePageSettings } from './usePageSettings';
import * as I from '../editor/icons';
import type { CommentMarks } from '../editor/commentsContext';
import type { OutlineEntry } from '../comments/outline';
import { openCounts, useComments } from '../comments/useComments';

// A page (spec 033, T036; mockup frames 2–5, owner's C1): a top bar with the
// shell's ☰ or » (spec 034: the sidebar replaced the way back to the list),
// where the page is (spec 037), whether it is saved and who else is here, then
// the page's head (PageHead) and the editor. Comments (slice 6, C1): the top bar's Comments
// button opens a panel beside the page, a sheet on a phone (Comments.tsx).
//
// A database's row is such a page too, with its properties between title and
// text (spec 035, T022; the caller draws them: this file is in the first load,
// and they are the database's code). In a `peek`, beside or over its table
// (T023, ui/Peek), the same page gets a bar of its own: Close and Open as full
// page in place of the shell's button and the path. One screen for each place a page is open in, so what a page
// learns later reaches the peek too.
//
// The editor is its own chunk (T040): the page list never loads it.
const Editor = lazy(() => import('../editor/Editor'));
// The comments panel too, once it is first opened.
const CommentsPanel = lazy(() => import('./Comments'));

type User = NonNullable<Me['user']>;

export type PageScreenProps = {
  id: string;
  me: User;
  lead?: ReactNode;
  /** What to draw when the page is a database. */
  database?: (page: Page, canEdit: boolean) => ReactNode;
  /** A row's properties, or nothing for any other page. `onTitle`: the row
   *  was renamed, in the table or by somebody else. */
  properties?: (page: Page, canEdit: boolean, onTitle: (title: string) => void) => ReactNode;
  /** Opened to comment on it: the comments open with the page, and
   *  `onCommenting` says that they did. */
  commenting?: boolean;
  onCommenting?: () => void;
  peek?: { onClose: () => void; onOpenFull: () => void; /** Room for the comments beside the text. */ wide: boolean };
  /** The row opened from a database in this document (RowPeek). A database
   *  draws its own. */
  rowPeek?: ReactNode;
};

const CloseIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="size-button-icon-size-md">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);
const FullPageIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-button-icon-size-md">
    <path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" />
  </svg>
);

/** The caret at the start of the page's text. */
function toText(column: HTMLElement) {
  const text = column.querySelector<HTMLElement>('[data-slate-editor]');
  if (!text?.isContentEditable) return;
  text.focus();
  const sel = document.getSelection();
  sel?.selectAllChildren(text);
  sel?.collapseToStart();
}

export function PageScreen({ id, me, lead, database, properties, peek, commenting, onCommenting, rowPeek }: PageScreenProps) {
  const [page, setPage] = useState<Page | null>(null);
  // Which reading (nonce) the page on screen is from.
  const [reading, setReading] = useState(0);
  const head = usePageHead(id, page);
  const { title } = head;
  const settings = usePageSettings(id, page, head.say);
  const { fullWidth } = settings;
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
  // As its button opens them, once the page says who may write in it.
  const ready = !!page;
  useEffect(() => {
    if (!commenting || !ready) return;
    setFocus(canEdit && !touch ? '' : null);
    setPanel(true);
    onCommenting?.();
    // Once for each time it is asked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commenting, ready]);
  const openCount = comments.list.filter((c) => !c.resolvedAt).length;

  useEffect(() => {
    let alive = true;
    // Read again, its head stays: someone may be typing in it.
    setPage((p) => (p?.id === id ? p : null));
    setError('');
    // Its head may be saved while the page is on its way, from the screen
    // left a moment ago: then what comes is older, and is asked for again.
    const read = async (): Promise<Page> => {
      const before = headConfirmed(id);
      const p = await api.page(id);
      return before === headConfirmed(id) ? p : read();
    };
    Promise.all([read(), api.workspaces()])
      .then(([p, workspaces]) => {
        if (!alive) return;
        // A viewer is not shown an editable page whose saves the server
        // would refuse (web/'s rule). The server decides in the end.
        setCanEdit(workspaces.find((w) => w.id === p.workspaceId)?.role !== 'viewer');
        setPage(p);
        setReading(nonce);
      })
      .catch(() => alive && setError(t('This page could not be loaded.')));
    return () => {
      alive = false;
    };
  }, [id, nonce]);
  // The tab's title is the page's while it is open, and the app's again
  // after (the list set none, so it kept the last page's title). A row beside
  // its table leaves the database's.
  const name = page && !peek ? title || t('Untitled') : null;
  useEffect(() => {
    if (name === null) return;
    const before = document.title;
    document.title = name;
    return () => void (document.title = before);
  }, [name]);

  const onReset = useCallback(() => setNonce((n) => n + 1), []);
  // The text waits for the new reading: the old one would open over it.
  const current = reading === nonce;
  const shape = page && current ? readBody(page.content).shape : null;
  // The editor's chunk did not arrive (#1465): no "Saved" and no comments
  // for a text that is not on screen (audit).
  const [editorFailed, setEditorFailed] = useState(false);
  const collection = page?.type === 'collection';
  const editing = !!page && current && !collection && shape !== 'blocknote' && !editorFailed;
  const column = useRef<HTMLDivElement>(null);
  const commentsButton = useRef<HTMLButtonElement>(null);

  // A database opened by its address before the sidebar knew what it was.
  if (page && collection && database) return <>{database(page, canEdit)}</>;

  const openComments = () => {
    // From the top bar, the page's own box (web/'s rule); on a phone not
    // focused, which would raise the keyboard over the comments the sheet was
    // opened to read (audit).
    setFocus(canEdit && !touch ? '' : null);
    setPanel(true);
  };
  const people = [{ key: me.id, name: me.name || me.email, picture: me.avatar }, ...peers.map((p) => ({ key: p.id, name: p.name, picture: p.avatar }))];
  const saveLabel = save === 'saving' ? t('Saving…') : save === 'failed' ? t('Not saved') : t('Saved');
  // One landmark `main` on the screen: beside a table that is the table's.
  const Body = peek ? 'div' : 'main';
  return (
    <>
      <header className="sticky top-0 z-(--layer-sticky) shrink-0 border-b-(length:--border-width-hairline) border-border-default bg-surface-default">
        <div data-peek-bar={!!peek || undefined} data-wide={fullWidth || undefined} className="mx-auto flex h-comments-panel-top max-w-page-width items-center gap-200 px-300 data-wide:max-w-full data-peek-bar:max-w-full data-peek-bar:px-200">
          {peek ? (
            <span className="mr-auto flex shrink-0 gap-50">
              <Button emphasis="low" size={touch ? 'finger' : 'md'} icon={<CloseIcon />} label={t('Close')} onClick={peek.onClose} />
              <Button emphasis="low" size={touch ? 'finger' : 'md'} icon={<FullPageIcon />} label={t('Open as full page')} onClick={peek.onOpenFull} />
            </span>
          ) : (
            <>
              {lead}
              {page ? <PagePath page={page} title={title} icon={head.icon} /> : <span className="mr-auto" />}
            </>
          )}
          {editing && (
            <span role="status" className="text-sm whitespace-nowrap text-text-muted">
              {canEdit ? saveLabel : t('Can view')}
            </span>
          )}
          {/* In a peek only once somebody else is there: its bar is short. */}
          {(!peek || peers.length > 0) && (
            <AvatarStack
              // Read out with the names: the stack is one image to a screen reader.
              label={t('On this page: {names}', { names: people.map((p) => p.name).join(', ') })}
              people={people}
            />
          )}
          {editing && (
            // A long title gives way, not the button: it was 18 px wide (audit).
            <span className="flex shrink-0">
            <Button
              ref={commentsButton}
              emphasis="low"
              size={touch ? 'finger' : 'sm'}
              pressed={panel}
              // The comment function's icon (menuIcons.tsx), named directly: the
              // table would bring every menu icon into the first load.
              icon={<I.CommentIcon />}
              onClick={() => (panel ? setPanel(false) : openComments())}
              // The count alone on a phone: the word took the title's room
              // ("Launch p…" at 390 px, audit). With none open it is an icon
              // button, as wide as it is high: 34 px was too narrow for a finger.
              {...(touch && !openCount
                ? { label: t('Comments') }
                : {
                    'aria-label': openCount > 0 ? plural(openCount, 'Comments, {n} open', 'Comments, {n} open') : t('Comments'),
                    children: touch ? String(openCount) : openCount > 0 ? `${t('Comments')} ${openCount}` : t('Comments'),
                  })}
            />
            </span>
          )}
          {page && <PageActions page={page} title={title} canEdit={canEdit} head={head} settings={settings} onComments={editing ? openComments : undefined} onTrashed={peek?.onClose} />}
        </div>
      </header>
      {/* The panel takes its width from the page on a desktop (C1), and a
          block's mark stands right of the block, in the page's gutter (C3). */}
      {/* In a peek this is what scrolls, under the bar. Comments that take
          its whole width leave nothing under them to press or Tab to. */}
      <div
        data-panel={(panel && !touch && (!peek || peek.wide)) || undefined}
        data-peek-body={!!peek || undefined}
        data-covered={(!!peek && !peek.wide && panel && !touch) || undefined}
        className="data-panel:pr-comments-panel-width data-peek-body:h-full data-peek-body:min-h-0 data-peek-body:overflow-y-auto data-peek-body:overscroll-contain data-covered:invisible"
      >
      <Body>
      {page && <PageCover head={head} canEdit={canEdit} />}
      <div ref={column} data-touch={touch || undefined} data-wide={fullWidth || undefined} className="mx-auto flex max-w-page-width flex-col gap-300 px-comments-panel-page-gutter py-400 data-touch:pl-400 data-wide:max-w-full">
        {page && <PageHead head={head} canEdit={canEdit} level={peek ? 2 : 1} isPrivate={settings.private} shared={settings.shared} onEnter={() => column.current && toText(column.current)} />}
        {page && properties?.(page, canEdit, head.follow)}
        {error && <Alert>{error}</Alert>}
        {saveError && <Alert>{saveError}</Alert>}
        {shape === 'blocknote' && (
          // An instance not converted (NIGARI_NEXT=1 without convert-blocks):
          // this editor cannot open the old shape, and saving the new one
          // would be refused. Say what to do instead (docs/decisions.md).
          <Alert>{t('This page is stored for the current editor. Stop nigari, run nigari convert-blocks, then start it again to open pages here.')}</Alert>
        )}
        {page && current && !collection && shape !== 'blocknote' && (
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
      </div>
      </Body>
      </div>
      {page && !collection && !peek && rowPeek}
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
          within={peek && (peek.wide ? 'beside' : 'over')}
          focus={focus}
          onFocus={setFocus}
          onClose={() => {
            setPanel(false);
            // What was under them had no focus to go back to; the button that
            // opened them has. A sheet gives it back itself.
            if (peek && !touch) commentsButton.current?.focus();
          }}
        />
        </OnDemand>
      )}
    </>
  );
}
