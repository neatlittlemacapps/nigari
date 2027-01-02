import { lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Me, PageMeta } from '../api';
import { t } from '../i18n';
import { closePeek, navigate, openPeek, pagePath, useNarrow, useNarrowForNotes, usePeek, useRoute, useTouch } from '../router';
import { DatabaseHostProvider, type DatabaseHost } from '../database/host';
import { settings } from '../settings';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { OnDemand } from '../ui/OnDemand';
import { DocTabs } from '../ui/DocTabs';
import { PageScreen } from '../pages/PageScreen';
import { Home } from '../pages/Home';
import { TopBar } from './TopBar';
import { Sidebar } from './Sidebar';
import { useShelf } from './useShelf';
import { usePageCommands } from './usePageCommands';
import { useTabs } from './useTabs';
import { useTabPages } from './useTabPages';
import { pageGlyph } from './pageGlyph';
import { NotesList } from './NotesList';
import { ExpandIcon, MenuIcon } from './icons';
import { PageSurroundings } from './PageSurroundings';

// The signed-in frame (spec 034, T008, T011, T017, T020; mockup C1, C5): the
// sidebar beside the screen on a desktop, inside a drawer behind ☰ on a
// phone, and the screen the address names.
//
// Workspace: the one kept in nigari-ws while the person is still in it, else
// their first. Opening a page of another workspace (a link, the last page
// opened) switches the sidebar to it, so the tree never shows one workspace
// beside another's page.
//
// "/" (R7): when the app starts there, it opens the last page opened in the
// workspace kept, so a
// reload or a bookmark of the app goes back to work; after that "/" is the
// home screen. Document tabs (slice 7) will put the active tab first. Any
// address the app does not know becomes "/".

type User = NonNullable<Me['user']>;

// The phone's drawer is its own chunk, loaded the first time ☰ is pressed: a
// desktop never needs it, and Base UI's dialog is not in the first load (SC-005).
const Drawer = lazy(() => import('../ui/Drawer').then((m) => ({ default: m.Drawer })));
// The search box, loaded the first time it opens (T031). A chunk that does
// not arrive (offline, or a tab left open over a release) closes the box and
// says so, rather than taking the whole app down (code review; ui/OnDemand).
const Search = lazy(() => import('./Search'));
// The template gallery (spec 037, T028), when it is opened.
const TemplateGallery = lazy(() => import('./TemplateGallery'));
// A database's screen: its table and editors are no part of reading a page.
const DatabaseScreen = lazy(() => import('../pages/DatabaseScreen'));
// The properties of a database's row on its page: a document never loads them.
const RowPage = lazy(() => import('../database/RowPage'));
// A row opened from a database in a document: only then.
const RowPeek = lazy(() => import('../pages/RowPeek'));

/** Ctrl+K, and ⌘K: the search box. Both on a Mac, as web/ takes both (⌃K
 *  has always opened it there). Not with Shift or Alt, which other chords
 *  may want, and not while an input method composes a word. The key that
 *  types k; the key in K's place only where the layout types no Latin
 *  letter there (Cyrillic, Greek): by place alone, Colemak's Ctrl+E (the
 *  inline code mark) and Dvorak's Ctrl+T opened search (code review). */
const isSearchChord = (e: KeyboardEvent) =>
  (e.ctrlKey || e.metaKey) &&
  !e.shiftKey &&
  !e.altKey &&
  !e.isComposing &&
  (e.key === 'k' || e.key === 'K' || (e.code === 'KeyK' && !/^[a-z]$/i.test(e.key)));

/** T alone, web/'s key for the template gallery. Never while something is
 *  typed, nor held down. */
const isTemplateKey = (e: KeyboardEvent) => {
  if (e.key !== 't' || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.isComposing) return false;
  const at = document.activeElement;
  return !(at instanceof HTMLElement && (at.isContentEditable || at.closest('input, textarea, select')));
};

/** The search box's own field has the focus: it is the one combobox in a
 *  dialog (the trash's field is not one). */
const inSearchBox = (el: Element | null) => !!el && el.getAttribute('role') === 'combobox' && !!el.closest('[role="dialog"]');

/** A dialog or menu of its own is open (the trash, a confirmation, a page's
 *  menu): Ctrl+K leaves it be rather than stacking a second modal over it
 *  (code review). Looked for on the page, not around the focus, which
 *  reaches a dialog a moment after it opens. The drawer and the search box
 *  itself are no such thing: search closes the one and toggles the other.
 *  Nor is a row open over its database (ui/Peek): it is a page being read
 *  and written, and search opens over it as over any page. */
const otherModalOpen = () =>
  [...document.querySelectorAll('[role="dialog"]:not([data-peek], [data-drawer]), [role="alertdialog"], [role="menu"]')].some(
    (modal) => !(modal.getAttribute('role') === 'dialog' && modal.querySelector('[role="combobox"]')),
  );

export function Shell({
  me,
  version,
  language,
  rowsInNewTab,
  onLanguage,
  focusAccount,
  onSignOut,
  notice,
}: {
  me: User;
  version: string;
  /** The account's chosen language; '' follows the browser. */
  language: string;
  /** The account's "Open rows in new tab". */
  rowsInNewTab: boolean;
  onLanguage: (language: string) => void;
  /** Drawn anew after a language change: focus goes back to where the
   *  person menu was opened from, not to the page's start (code review). */
  focusAccount?: boolean;
  onSignOut: () => void;
  notice?: string;
}) {
  const route = useRoute();
  const peeking = !!usePeek();
  const touch = useTouch();
  // The drawer on a phone, and in any window too narrow for the sidebar
  // beside the page, whatever points at it (code review: a desktop window
  // made narrow kept a 320 px sidebar and an 80 px page).
  const narrow = useNarrow();
  const notesNarrow = useNarrowForNotes();
  // Notes mode (US9): kept in web/'s key, so on in one frontend is on in
  // the other. The tag is not kept, as in web/: a filter left on is the one
  // people forget and then miss notes for. It goes with the mode, and with
  // the workspace, whose tags are others.
  const [notesMode, setNotesMode] = useState(settings.notesMode);
  const drawerForm = touch || narrow;
  const { pages, templates: allTemplates, favorites, toggleFavorite, workspaces, failed, reload, read } = useShelf();
  const [wsId, setWsId] = useState(settings.workspace);
  const workspace = workspaces.find((w) => w.id === wsId) ?? workspaces[0];
  const [collapsed, setCollapsed] = useState(settings.sidebarCollapsed);
  // Where the notes go: a column of their own between sidebar and page
  // where the window holds both and the page; else inside the sidebar,
  // above the tree, as in the drawer (code review: at 960 px the column
  // left the page 320 px; then turning the whole shell into the drawer
  // took the tabs and the focus with it). A folded sidebar leaves room.
  const notesColumn = notesMode && !drawerForm && (collapsed || !notesNarrow);
  const [tag, setTag] = useState<string | null>(null);
  useEffect(() => setTag(null), [wsId]);
  const toggleNotesMode = () => {
    const on = !notesMode;
    setNotesMode(on);
    settings.setNotesMode(on);
    if (!on) setTag(null);
  };
  const [drawer, setDrawer] = useState(false);
  const [drawerUsed, setDrawerUsed] = useState(false);
  // A refused New page: said over the screen, where it was pressed or
  // whence the drawer closed (code review: said in the sidebar, it hid in a
  // closed drawer or a folded sidebar). Gone with the next try or screen.
  // The same place says what was done where the screen does not show it (a
  // page moved to another workspace).
  // `at`: the address it was said at. A template trashed from its own page
  // leads away from it, and its Undo is said on the page that comes.
  const [said, setSaid] = useState<{ text: string; note?: boolean; action?: { label: string; run: () => void }; at?: string }>({ text: '' });
  const setError = useCallback((text: string) => setSaid({ text }), []);
  const where = route.name === 'page' ? route.id : '';
  useEffect(() => setSaid((s) => (s.at === location.pathname ? s : { text: '' })), [where]);
  const collapseButton = useRef<HTMLButtonElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  const [focusPending, setFocusPending] = useState(!!focusAccount);
  // Set when the person folds or unfolds the sidebar: focus then goes to the
  // button that undoes it, as the one pressed has left the page (code review).
  const toggled = useRef(false);
  const byId = useMemo(() => new Map((pages ?? []).map((p) => [p.id, p])), [pages]);
  const templates = useMemo(() => allTemplates.filter((p) => p.workspaceId === workspace?.id), [allTemplates, workspace?.id]);
  const currentId = route.name === 'page' ? route.id : undefined;
  const meta = currentId ? byId.get(currentId) : undefined;
  // The document tabs (US8). Kept on any screen, drawn only beside a
  // sidebar: a phone shows one page at a time.
  // A tab goes when its page went: to the trash, or, for one the list does
  // not hold, when the server says it is not there (useTabPages: deleted for
  // good, a workspace left; a database's row, which the list leaves out, is
  // found and stays). The tabs come first and the pages they need after, so
  // the check reads them through a ref.
  const tabs = useTabs(currentId);
  const tabPages = useTabPages(tabs.tabs, (id) => byId.has(id), pages !== null, currentId);
  // Not the page on screen, as in web/: it is still shown, and the next
  // page opened in place takes its tab (code review: dropped, the next one
  // went to the end).
  const gone = tabs.tabs.filter((id) => {
    if (id === currentId) return false;
    const p = byId.get(id);
    return p ? p.trashed : tabPages.get(id) === 'gone';
  });
  useEffect(() => {
    if (gone.length) tabs.drop(gone);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gone.join()]);

  /** The page last opened in a workspace. */
  const lastOpened = (id: string | undefined) =>
    settings.recents().find((r) => {
      const p = byId.get(r);
      return p && !p.trashed && p.workspaceId === id;
    });

  const pickWorkspace = (id: string) => {
    setWsId(id);
    settings.setWorkspace(id);
  };

  // An unknown address is "/"; "/" at the start opens the last page opened.
  const started = useRef(false);
  useEffect(() => {
    if (route.name === 'home' && location.pathname !== '/') navigate('/', true);
    if (started.current || pages === null) return;
    started.current = true;
    if (route.name !== 'home') return;
    // The last opened in the workspace kept: one opened in another would
    // switch the sidebar away from the workspace the person last chose.
    const last = lastOpened(workspace?.id);
    if (last) navigate(pagePath(last), true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, pages, byId]);

  // The page on screen is remembered, and its workspace is the sidebar's.
  useEffect(() => {
    if (currentId) settings.opened(currentId);
  }, [currentId]);
  const listed = meta ?? allTemplates.find((p) => p.id === currentId);
  useEffect(() => {
    if (listed && listed.workspaceId !== workspace?.id) pickWorkspace(listed.workspaceId);
    // Only when the page or its workspace changes: a switch the person made
    // with a page of another workspace on screen leaves that page (below).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listed?.id, listed?.workspaceId]);

  const switchTo = (id: string) => {
    pickWorkspace(id);
    // The page on screen belongs to the workspace left: open the last one
    // opened in this one, or its home screen.
    const last = lastOpened(id);
    navigate(last ? pagePath(last) : '/');
  };

  const open = (id: string) => {
    setDrawer(false);
    navigate(pagePath(id));
  };
  // The row whose title is a field: Rename, or a page just made on a desktop
  // (T024: the caret in its title). In the drawer the page opens and the
  // drawer closes, so there is no row to type in; the page's text has it.
  const [renaming, setRenaming] = useState<string | null>(null);
  // The same for a database just made where the tree has no row to type in:
  // unlike a page it has no text, so its heading is the field (FR-017).
  const [naming, setNaming] = useState<string | null>(null);
  // A document tab where the tabs are drawn; in the drawer, where they are
  // not, a tab of the browser, as before (code review: it opened in place,
  // its tab added to a row nobody sees).
  const openInNewTab = (id: string) => {
    setDrawer(false);
    if (drawerForm) window.open(pagePath(id), '_blank', 'noopener');
    else tabs.openBeside(id);
  };
  const commands = usePageCommands({
    pages,
    templates: allTemplates,
    toggleFavorite,
    workspace,
    current: currentId,
    reload,
    setError,
    announce: (text, failed, action) => {
      if (text) setDrawer(false);
      setSaid({ text, note: !failed, action, at: location.pathname });
    },
    onOpen: open,
    onMade: (id, parentId, type) => {
      setDrawer(false);
      navigate(pagePath(id));
      // The title as a field in the tree's row; not where that row is not
      // drawn: in the drawer, or with the Documents tree stepped aside for
      // the notes (code review: the field was turned on in no row, and
      // came up later when Notes mode went off).
      // Beside the notes the databases at the top still have their section.
      const asideForNotes = notesMode && workspace?.treeMode !== 'mixed' && !(type === 'collection' && !parentId);
      if (!drawerForm && !asideForNotes) setRenaming(id);
      else if (type === 'collection') setNaming(id);
    },
    onRenaming: setRenaming,
    onOpenInNewTab: openInNewTab,
  });
  const newPage = () => {
    setDrawer(false);
    commands.add(null);
  };
  const newDatabase = () => {
    setDrawer(false);
    commands.add(null, 'collection');
  };
  // The search box (T031). Its shortcut is the shell's, on the window, so it
  // works wherever focus is, mid-sentence in the page included: looking
  // something up is what interrupts writing. Pressed again, it closes it.
  //
  // The box takes the focus a moment after it opens, longer the first time,
  // while its chunk loads. Letters typed in that moment went where focus
  // was: the first letter of a quick "Ctrl+K, pasture" landed in the page's
  // text, and the box searched "asture" (the test caught it). Until the
  // field has the focus, letters are held here and handed to the box.
  const [search, setSearch] = useState(false);
  const [searchUsed, setSearchUsed] = useState(false);
  const [typedAhead, setTypedAhead] = useState('');
  const holding = useRef(false);
  const showSearch = (on: boolean) => {
    holding.current = on;
    setTypedAhead('');
    setDrawer(false);
    setSearchUsed(true);
    setSearch(on);
  };
  // The template gallery: what it was opened from, which has the focus again
  // once it closes. On a phone that left with the drawer: then its ☰.
  const [gallery, setGallery] = useState<{ from: Element | null } | null>(null);
  const showGallery = (from: Element | null) => {
    setError('');
    setDrawer(false);
    setGallery({ from });
  };
  // A reader makes no page, so there is nothing to choose one for.
  const mayUseTemplates = useRef(false);
  mayUseTemplates.current = !!workspace && workspace.role !== 'viewer';
  const searchOpen = useRef(false);
  searchOpen.current = search;
  const tabsNow = useRef(tabs);
  tabsNow.current = tabs;
  const tabsShown = useRef(!drawerForm);
  tabsShown.current = !drawerForm;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Ctrl+Alt+→ / ←, web/'s keys: Ctrl itself, not ⌘, as ⌘⌥←/→ is the
      // browser's own tab switch on a Mac. With fewer than two tabs, or a
      // dialog or menu open, the keys go where they were going.
      if (e.ctrlKey && e.altKey && !e.metaKey && !e.shiftKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        // Not where the row is not drawn (code review): the keys would move
        // between pages with nothing on screen to say so.
        if (!tabsShown.current || otherModalOpen() || searchOpen.current) return;
        if (tabsNow.current.cycle(e.key === 'ArrowRight' ? 1 : -1)) {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }
      if (isSearchChord(e)) {
        if (otherModalOpen()) return;
        e.preventDefault();
        showSearch(!searchOpen.current);
        return;
      }
      if (!holding.current) {
        if (!isTemplateKey(e) || !mayUseTemplates.current || searchOpen.current || otherModalOpen()) return;
        e.preventDefault();
        showGallery(document.activeElement);
        return;
      }
      if (inSearchBox(document.activeElement)) {
        holding.current = false;
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      // Held: a letter goes to the query; Backspace takes the last one back;
      // Enter, Delete and Tab wait for the box (code review: Backspace and
      // Enter still edited the page).
      if (e.key.length === 1) setTypedAhead((cur) => cur + e.key);
      else if (e.key === 'Backspace') setTypedAhead((cur) => cur.slice(0, -1));
      else if (e.key !== 'Enter' && e.key !== 'Delete' && e.key !== 'Tab') return;
      e.preventDefault();
      e.stopPropagation();
    };
    // Capturing, so a held key never reaches the editor's own handlers.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // A part loaded on demand that did not arrive (ui/OnDemand, #1465): the
  // drawer closes, so the message is seen, and the shell says it.
  const loadFailed = useCallback((message: string) => {
    setDrawer(false);
    setError(message);
  }, [setError]);
  const searchUnavailable = () => {
    showSearch(false);
    // Unmounted, so the next Ctrl+K tries again and says so again.
    setSearchUsed(false);
    loadFailed(t('Search could not be loaded. Reload the page and try again.'));
  };
  const collapse = (on: boolean) => {
    toggled.current = true;
    setCollapsed(on);
    settings.setSidebarCollapsed(on);
  };
  useEffect(() => {
    if (!toggled.current) return;
    toggled.current = false;
    (collapsed ? expandButton : collapseButton).current?.focus();
  }, [collapsed]);

  const notesList = pages && (
    <NotesList pages={pages} workspace={workspace?.id ?? ''} current={currentId} tag={tag} onClearTag={() => setTag(null)} onOpen={open} touch={touch} />
  );
  const sidebar = (
    <Sidebar
      pages={pages}
      templates={templates}
      onGallery={showGallery}
      failed={failed}
      favorites={favorites}
      workspaces={workspaces}
      workspace={workspace}
      onWorkspace={switchTo}
      notesMode={notesMode}
      onNotesMode={toggleNotesMode}
      tag={tag}
      onTag={setTag}
      notes={notesMode && !notesColumn ? notesList : undefined}
      current={currentId}
      onOpen={open}
      onNewPage={newPage}
      onNewDatabase={newDatabase}
      onSearch={() => showSearch(true)}
      commands={commands}
      renaming={renaming}
      onRenaming={setRenaming}
      onCollapse={drawerForm ? undefined : () => collapse(true)}
      collapseRef={collapseButton}
      me={me}
      version={version}
      language={language}
      onLanguage={(lang) => {
        setDrawer(false);
        onLanguage(lang);
      }}
      onSignOut={() => {
        setDrawer(false);
        onSignOut();
      }}
      onLoadFailed={loadFailed}
      focusPerson={focusPending && !drawerForm && !collapsed}
      touch={touch}
    />
  );
  // After a language change: the person's row where the sidebar shows (its
  // own effect, which runs first), else the button that brings it (☰ or »).
  // Once: a sidebar mounted again later (a window widened) takes no focus.
  useEffect(() => {
    if (!focusPending) return;
    if (drawerForm) openButton.current?.focus();
    else if (collapsed) expandButton.current?.focus();
    setFocusPending(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The button at the start of every top bar: ☰ where the sidebar is a
  // drawer, » once it is folded away on a desktop.
  // In a box that does not shrink: a long title squeezed ☰ to 20 px wide
  // (ux-ui-audit, 2.5.8).
  const leadButton = drawerForm ? (
    <Button
      ref={openButton}
      emphasis="low"
      size={touch ? 'finger' : 'sm'}
      icon={<MenuIcon />}
      label={t('Open sidebar')}
      onClick={() => {
        setDrawerUsed(true);
        setDrawer(true);
      }}
    />
  ) : collapsed ? (
    <Button ref={expandButton} emphasis="low" size="sm" icon={<ExpandIcon />} label={t('Show sidebar')} onClick={() => collapse(false)} />
  ) : null;
  const lead = leadButton && <div className="flex shrink-0">{leadButton}</div>;

  const recent = settings
    .recents()
    .flatMap((id) => {
      const p = byId.get(id);
      return p && !p.trashed && p.workspaceId === workspace?.id ? [p] : [];
    });
  const message = said.text || notice;
  const alert = message ? (
    <div className="flex flex-wrap items-center gap-200 px-300 pt-200">
      <div className="min-w-0 flex-auto">
        <Alert tone={said.note ? 'note' : 'danger'}>{message}</Alert>
      </div>
      {said.action && (
        <Button size={touch ? 'finger' : 'sm'} onClick={said.action.run}>
          {said.action.label}
        </Button>
      )}
    </div>
  ) : null;
  // What a database asks of the app, on a page of its own or in a document.
  const [commenting, setCommenting] = useState<string | null>(null);
  const peekFrom = useRef<HTMLElement | null>(null);
  const mayWrite = (workspaceId: string | undefined) => !!workspaces.length && workspaces.find((w) => w.id === workspaceId)?.role !== 'viewer';
  // A database that is a template is not in the page list.
  const workspaceOf = (id: string) => (byId.get(id) ?? allTemplates.find((p) => p.id === id))?.workspaceId;
  const host: DatabaseHost = {
    me,
    rowsInNewTab,
    onOpenInNewTab: openInNewTab,
    favorites,
    onFavorite: (id) => void commands.run('favourite', id),
    peekFrom,
    openPeek: (row, comment, from = null) => {
      if (route.name !== 'page') return;
      peekFrom.current = from;
      if (comment) setCommenting(row.id);
      openPeek(route.id, row);
    },
    commenting,
    onCommenting: () => setCommenting(null),
    // A viewer is offered no change the server would refuse.
    mayWrite: (id) => mayWrite(workspaceOf(id)),
    workspaceOf,
    // Only a database's row has any. The page list knows what a page is in,
    // but for a few (RowPage's `listed`).
    properties: (page, canEdit, onTitle) => {
      const above = byId.get(page.parentId ?? '');
      if (!page.parentId || (above ? above.type !== 'collection' : !pages && !failed)) return null;
      return (
        <OnDemand failed={<Alert>{t('The properties could not be loaded. Reload the page and try again.')}</Alert>}>
          <RowPage page={page} canEdit={canEdit} onTitle={onTitle} listed={!!above} databaseTitle={above?.title} />
        </OnDemand>
      );
    },
  };
  const database = (page: PageMeta, canEdit: boolean) => (
    <OnDemand
      key={page.id}
      failed={
        <>
          <TopBar lead={lead} title={page.title || t('Untitled')} />
          <div className="px-400 py-300">
            <Alert>{t('This database could not be loaded. Reload the page and try again.')}</Alert>
          </div>
        </>
      }
    >
      <DatabaseScreen
        page={page}
        canEdit={canEdit}
        lead={lead}
        // Once the page list holds it: the screen is drawn anew then, and the
        // title would lose the focus.
        naming={naming === page.id && (byId.has(page.id) || failed)}
        onNamed={() => setNaming(null)}
      />
    </OnDemand>
  );
  const screen =
    route.name === 'page' ? (
      meta?.type === 'collection' ? (
        database(meta, mayWrite(meta.workspaceId))
      ) : (
        <PageScreen
          key={route.id}
          id={route.id}
          me={me}
          lead={lead}
          // Once the sidebar has its pages it names the database itself, above:
          // drawn here before that, it would be loaded twice.
          database={(page, canEdit) => (pages || failed ? database(page, canEdit) : null)}
          properties={host.properties}
          rowPeek={
            peeking && (
              <OnDemand
                onFailed={() => {
                  closePeek();
                  setError(t('The row could not be opened. Reload the page and try again.'));
                }}
              >
                <RowPeek page={route.id} />
              </OnDemand>
            )
          }
        />
      )
    ) : (
      <Home recent={recent} onNewPage={newPage} lead={lead} />
    );

  const searchBox = searchUsed && (
    <OnDemand onFailed={searchUnavailable}>
      <Search open={search} onClose={() => showSearch(false)} typedAhead={typedAhead} pages={pages ?? []} workspaces={workspaces} onOpen={open} touch={touch} />
    </OnDemand>
  );

  // One tree for the drawer's form and the sidebar's, with the screen in the
  // same place in both: two trees drew the open page anew when a window
  // crossed 900 px, with its editor, its connection and the caret in it.
  return (
    <>
      {drawerForm && drawerUsed && (
        <OnDemand
          onFailed={() => {
            setDrawerUsed(false);
            loadFailed(t('The sidebar could not be loaded. Reload the page and try again.'));
          }}
        >
          <Drawer open={drawer} onClose={() => setDrawer(false)} label={t('Sidebar')}>
            {sidebar}
          </Drawer>
        </OnDemand>
      )}
      {/* Fixed rather than a column beside the screen: the page's comments
          panel is fixed at the right edge in the same way, and the screen
          keeps the window's own scroll. */}
      {!drawerForm && !collapsed && (
        <aside className="fixed inset-y-0 left-0 z-(--layer-sticky) w-popover-width overflow-y-auto border-r-(length:--border-width-hairline) border-border-default bg-surface-sidebar">
          {sidebar}
        </aside>
      )}
      {searchBox}
      {gallery && (
        <OnDemand
          onFailed={() => {
            setGallery(null);
            loadFailed(t('The templates could not be loaded. Reload the page and try again.'));
          }}
        >
          <TemplateGallery
            templates={templates}
            workspace={workspace?.id ?? ''}
            commands={commands}
            onClose={() => setGallery(null)}
            returnTo={() => (gallery.from instanceof HTMLElement && gallery.from.isConnected && gallery.from !== document.body ? gallery.from : openButton.current)}
          />
        </OnDemand>
      )}
      {/* Between sidebar and page, fixed as the sidebar is: it scrolls on
          its own while the page keeps the window's scroll. As wide as the
          sidebar (mockup C3 drew 300 px): a token of its own changed
          tokens.css, which every wiki screenshot of web/ is hashed against,
          for a width web/ never draws. */}
      {notesColumn && (
        // Named: beside the sidebar's, two unnamed asides read alike
        // (ux-ui-audit, axe landmark-unique).
        <aside
          aria-label={t('Notes')}
          data-sidebar={!collapsed || undefined}
          className="fixed inset-y-0 left-0 z-(--layer-sticky) w-popover-width overflow-y-auto border-r-(length:--border-width-hairline) border-border-default bg-surface-default p-150 data-sidebar:left-popover-width"
        >
          {notesList}
        </aside>
      )}
      <div data-sidebar={(!drawerForm && !collapsed) || undefined} className="data-sidebar:pl-popover-width">
        <div data-notes={notesColumn || undefined} className="data-notes:pl-popover-width">
        {/* Not for a single page, as in web/: one tab is no choice. */}
        {/* A landmark of its own, as the sidebar's nav is: outside one, a
            screen reader's list of regions misses it (axe region). */}
        {!drawerForm && tabs.tabs.length > 1 && (
          <nav aria-label={t('Open pages')}>
          <DocTabs
            label={t('Open pages')}
            tabs={tabs.tabs.map((id) => {
              const found = tabPages.get(id);
              const p = byId.get(id) ?? (found && found !== 'gone' ? found : undefined);
              return { id, title: p?.title || t('Untitled'), icon: p && pageGlyph(p) };
            })}
            current={currentId}
            onSelect={open}
            onClose={tabs.close}
            closeLabel={(title) => t('Close tab {title}', { title })}
          />
          </nav>
        )}
        {alert}
        <PageSurroundings me={me.id} workspaces={workspaces} pages={pages} read={read} byId={byId} favorites={favorites} commands={commands}><DatabaseHostProvider value={host}>{screen}</DatabaseHostProvider></PageSurroundings>
        </div>
      </div>
    </>
  );
}
