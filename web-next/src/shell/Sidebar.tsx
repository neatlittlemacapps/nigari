import { lazy, useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import type { Me, PageMeta, Workspace } from '../api';
import { t } from '../i18n';
import { settings } from '../settings';
import { IS_MAC } from '../platform';
import { Tree, type TreeNode } from '../ui/Tree';
import { NavRow } from '../ui/NavRow';
import { Button } from '../ui/Button';
import { OnDemand } from '../ui/OnDemand';
import { Avatar, toneFor } from '../ui/Avatar';
import { ancestors, pageTree, type TreePage } from './pageTree';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';
import { CollapseIcon, NewDatabaseIcon, NewPageIcon, SearchIcon, TagIcon, TrashIcon } from './icons';
import { tagsOf } from './notes';
import { formatNumber } from '../format';
import { Plus } from '../editor/icons';
import { pageGlyph, templateGlyph } from './pageGlyph';
import { pageMenuSections } from '../actions/page';
import type { PageCommand, PageCommands } from './usePageCommands';

const PersonMenu = lazy(() => import('./menus').then((m) => ({ default: m.PersonMenu })));
const PageMenu = lazy(() => import('./menus').then((m) => ({ default: m.PageMenu })));
const TemplateMenu = lazy(() => import('./menus').then((m) => ({ default: m.TemplateMenu })));
const MoveQuestion = lazy(() => import('./menus').then((m) => ({ default: m.MoveQuestion })));
const Trash = lazy(() => import('./Trash'));

// The sidebar (spec 034, T010; mockup C1), the same on a desktop and inside
// the phone's drawer: the workspace switcher, New page, Favourites, the
// workspace's pages as Documents and Collections or as one tree (its
// treeMode, through pageTree.ts), and the person at the foot.
//
// A page row has its + and ⋯ (slice 3): the ⋯, a right-click or Shift+F10
// opens the page's menu (actions/page.ts), and on a desktop rows drag before,
// after or inside each other. A person who may only read the workspace gets
// neither + nor drag, and the menu offers only what changes nothing (FR-006).
// Trash sits at the foot, over the person.
//
// The workspace's templates (spec 037, T027) have a section of their own after
// the pages, once there is one. As in web/, opening a row makes a page from
// the template: work done in the template itself would be in every page made
// from it later. Editing it is in the row's menu. A reader makes no page, and
// opens the template to read it.
//
// Search (slice 4) opens the shell's search box, as Ctrl+K / ⌘K does.
//
// Left out until its slice, rather than shown and dead: the user menu's
// Notes mode (US9).

type User = NonNullable<Me['user']>;

// The search box's shortcut, as the keys are written on this keyboard.
const SEARCH_CHORD = IS_MAC ? '⌘K' : 'Ctrl K'; // i18n-ok: key names, the same in every language

export type SidebarProps = {
  pages: PageMeta[] | null;
  /** This workspace's templates. */
  templates: PageMeta[];
  /** Opens the gallery, from this element. */
  onGallery: (from: HTMLElement) => void;
  failed: boolean;
  favorites: string[];
  workspaces: Workspace[];
  workspace: Workspace | undefined;
  onWorkspace: (id: string) => void;
  /** The page on screen. */
  current?: string;
  onOpen: (id: string) => void;
  onNewPage: () => void;
  onNewDatabase: () => void;
  /** Opens the search box (Ctrl+K / ⌘K). */
  onSearch: () => void;
  /** What the page commands do (usePageCommands). */
  commands: PageCommands;
  /** The row whose title is a field (Rename, or a page just made). */
  renaming: string | null;
  onRenaming: (id: string | null) => void;
  /** A desktop's «: folds the sidebar away. None in the drawer. */
  onCollapse?: () => void;
  /** The « button, for focus when the sidebar comes back. */
  collapseRef?: Ref<HTMLButtonElement>;
  me: User;
  /** The server's release, in the person's menu. */
  version: string;
  onSignOut: () => void;
  /** The account's chosen language ('' follows the browser), and its change. */
  language: string;
  onLanguage: (language: string) => void;
  /** A menu or the trash did not load (ui/OnDemand): the shell says so. */
  onLoadFailed: (message: string) => void;
  /** Focus on the person's row once drawn (after a language change). */
  focusPerson?: boolean;
  /** Notes mode (US9): on or off, and its switch in the person's menu. */
  notesMode: boolean;
  onNotesMode: () => void;
  /** The tag the notes are filtered by, and its choice in Tags. */
  tag: string | null;
  onTag: (tag: string | null) => void;
  /** The notes list, where the sidebar is a drawer: above the tree. */
  notes?: ReactNode;
  touch: boolean;
};

// Said when a menu's or the trash's chunk did not arrive (#1465).
const menuFailed = () => t('The menu could not be loaded. Reload the page and try again.');

const glyph = pageGlyph;

const toNode = (p: TreePage): TreeNode => ({
  id: p.id,
  title: p.title || t('Untitled'),
  icon: glyph(p),
  mark: p.shared ? t('Shared') : undefined,
  children: p.children.map(toNode),
});

export function Sidebar(props: SidebarProps) {
  const { pages, templates, failed, favorites, workspaces, workspace, current, onOpen, touch } = props;
  const wsId = workspace?.id ?? '';
  const mode = workspace?.treeMode === 'mixed' ? 'mixed' : 'split';
  const tree = useMemo(() => pageTree(pages ?? [], wsId, mode), [pages, wsId, mode]);
  const docs = useMemo(() => tree.docs.map(toNode), [tree]);
  const dbs = useMemo(() => tree.dbs.map(toNode), [tree]);
  const favs = useMemo(() => {
    const byId = new Map((pages ?? []).map((p) => [p.id, p]));
    return favorites.flatMap((id) => {
      const p = byId.get(id);
      return p && !p.trashed && p.workspaceId === wsId ? [{ id: p.id, title: p.title || t('Untitled'), icon: glyph(p) }] : [];
    });
  }, [pages, favorites, wsId]);

  // Expanded branches, per workspace, kept between visits (FR-003).
  const [expanded, setExpanded] = useState<string[]>(() => settings.expanded(wsId));
  useEffect(() => setExpanded(settings.expanded(wsId)), [wsId]);
  const change = (ids: string[]) => {
    setExpanded(ids);
    settings.setExpanded(wsId, ids);
  };
  // The page on screen is in view: its parents open, once it is known where
  // it sits. Once for each page opened, not on every reload of the tree (the
  // window's focus reloads it), so a branch the person closed over the open
  // page stays closed until they open a page again (code review).
  const placed = useRef('');
  useEffect(() => {
    if (!current || placed.current === `${wsId}/${current}` || !tree.parentOf.has(current)) return;
    placed.current = `${wsId}/${current}`;
    const up = ancestors(tree.parentOf, current);
    setExpanded((cur) => {
      const missing = up.filter((id) => !cur.includes(id));
      if (!missing.length) return cur;
      const next = [...cur, ...missing];
      settings.setExpanded(wsId, next);
      return next;
    });
  }, [current, tree, wsId]);

  const tags = useMemo(() => (props.notesMode ? tagsOf(pages ?? [], wsId) : []), [props.notesMode, pages, wsId]);

  const canWrite = !!workspace && workspace.role !== 'viewer';
  const byId = useMemo(() => new Map((pages ?? []).map((p) => [p.id, p])), [pages]);
  const isDb = (id: string) => byId.get(id)?.type === 'collection';
  // The page whose menu is open, and the element it hangs from.
  const [menu, setMenu] = useState<{ id: string; at: HTMLElement; open: boolean; favourites: boolean } | null>(null);
  // Which tree renames: the one whose menu chose Rename. A favourite may
  // also sit in a closed branch of the pages below, with no row there to
  // type in (code review); and a page in both would get two fields.
  const [renameInFavourites, setRenameInFavourites] = useState(false);
  const [trash, setTrash] = useState(false);
  const [trashUsed, setTrashUsed] = useState(false);
  const trashRow = useRef<HTMLButtonElement>(null);
  const menuPage = menu ? byId.get(menu.id) : undefined;
  const { commands } = props;
  // A page made inside another opens its branch, so its row is seen.
  const add = (id: string, type?: PageMeta['type']) => {
    setRenameInFavourites(false);
    if (!expanded.includes(id)) change([...expanded, id]);
    commands.add(id, type);
  };
  // Where the page in the menu can go, and the move that is asked about: asked
  // once the menu has closed, which holds the focus until then.
  const elsewhere = workspaces.filter((w) => w.id !== menuPage?.workspaceId && w.role !== 'viewer');
  const asking = useRef<{ page: PageMeta; to: Workspace } | null>(null);
  const [moving, setMoving] = useState<{ page: PageMeta; to: Workspace; open: boolean } | null>(null);
  const run = (action: PageCommand, id: string) => (action === 'addInside' ? add(id) : action === 'newDatabaseInside' ? add(id, 'collection') : commands.run(action, id));
  const rowTools = {
    expanded,
    onExpandedChange: change,
    current,
    onOpen,
    touch,
    onMenu: (id: string, at: HTMLElement) => {
      setRenameInFavourites(false);
      setMenu({ id, at, open: true, favourites: false });
    },
    menuLabel: (title: string) => t('Actions for “{title}”', { title }),
    onAdd: canWrite ? (id: string) => add(id) : undefined,
    addLabel: (title: string) => t('Add a page inside “{title}”', { title }),
    acceptsInside: (id: string) => !isDb(id),
    onDrop: canWrite ? commands.drop : undefined,
    renaming: renameInFavourites ? null : props.renaming,
    renameFrom: props.renaming ? (byId.get(props.renaming)?.title ?? '') : undefined,
    renameLabel: t('Title'),
    onRename: (id: string, title: string | null) => {
      props.onRenaming(null);
      setRenameInFavourites(false);
      if (title !== null) commands.rename(id, title.trim());
    },
  };

  // The template whose menu is open, and the element it hangs from.
  const [templateMenu, setTemplateMenu] = useState<{ id: string; title: string; at: HTMLElement; open: boolean } | null>(null);
  const templateNodes = useMemo(
    () => templates.map((p) => ({ id: p.id, title: p.title || t('Untitled'), icon: templateGlyph(p), hint: canWrite ? t('New page from this template') : undefined })),
    [templates, canWrite],
  );
  const fromTemplate = (id: string) => void commands.fromTemplate(id);

  const mixed = mode === 'mixed';
  return (
    <nav aria-label={t('Sidebar')} className="flex min-h-full flex-col gap-300 p-150">
      {/* The workspace and its commands: one group, closer than the sections. */}
      <div className="flex flex-col gap-50">
        <div className="flex items-center gap-50">
          <div className="w-full min-w-0">
            <WorkspaceSwitcher workspaces={workspaces} current={workspace} onPick={props.onWorkspace} touch={touch} onLoadFailed={() => props.onLoadFailed(menuFailed())} />
          </div>
          {props.onCollapse && <Button ref={props.collapseRef} emphasis="low" size="sm" icon={<CollapseIcon />} label={t('Hide sidebar')} onClick={props.onCollapse} />}
        </div>
        <NavRow inTree icon={<SearchIcon />} label={t('Search')} hint={touch ? undefined : SEARCH_CHORD} touch={touch} onClick={props.onSearch} />
        <NavRow
          inTree
          icon={<NewPageIcon />}
          label={t('New page')}
          touch={touch}
          onClick={() => {
            setRenameInFavourites(false);
            props.onNewPage();
          }}
        />
        {canWrite && (
          <NavRow
            inTree
            icon={<NewDatabaseIcon />}
            label={t('New database')}
            touch={touch}
            onClick={() => {
              setRenameInFavourites(false);
              props.onNewDatabase();
            }}
          />
        )}
      </div>

      {failed && pages === null && <p className="m-0 px-100 text-sm text-danger">{t('The pages could not be loaded. Try again.')}</p>}

      {favs.length > 0 && (
        <Section title={t('Favourites')}>
          <Tree
            label={t('Favourites')}
            nodes={favs}
            expanded={[]}
            onExpandedChange={() => {}}
            current={current}
            onOpen={onOpen}
            touch={touch}
            onMenu={(id, at) => {
              setRenameInFavourites(true);
              setMenu({ id, at, open: true, favourites: true });
            }}
            menuLabel={rowTools.menuLabel}
            renaming={renameInFavourites ? props.renaming : null}
            renameFrom={rowTools.renameFrom}
            renameLabel={rowTools.renameLabel}
            onRename={rowTools.onRename}
          />
        </Section>
      )}
      {props.notesMode && tags.length > 0 && (
        <Section title={t('Tags')} count={tags.length}>
          <div className="flex flex-col gap-50">
            {tags.map(({ tag, count }) => (
              <NavRow
                key={tag}
                inTree
                icon={<TagIcon />}
                label={`#${tag}`}
                hint={formatNumber(count)}
                // Case aside, as the filter is: the spelling shown is the
                // newest note's, which may not be the one picked (code review).
                pressed={props.tag?.toLowerCase() === tag.toLowerCase()}
                touch={touch}
                onClick={() => props.onTag(props.tag?.toLowerCase() === tag.toLowerCase() ? null : tag)}
              />
            ))}
          </div>
        </Section>
      )}
      {props.notes}
      {/* In Notes mode the notes list is the documents (web/, W58: the tree
          beside it repeated it). Not in one tree, which holds the
          databases too. */}
      {pages && !(props.notesMode && !mixed) && (
        <Section title={mixed ? t('Pages') : t('Documents')} count={tree.docCount}>
          {docs.length ? (
            <Tree label={mixed ? t('Pages') : t('Documents')} nodes={docs} {...rowTools} indentUpTo={touch ? 3 : undefined} />
          ) : (
            <p className="m-0 px-100 text-sm text-text-muted">{t('No pages yet.')}</p>
          )}
        </Section>
      )}
      {pages && !mixed && dbs.length > 0 && (
        <Section title={t('Collections')} count={tree.dbCount}>
          <Tree label={t('Collections')} nodes={dbs} {...rowTools} />
        </Section>
      )}
      {templates.length > 0 && (
        <Section title={t('Templates')} count={templates.length} add={canWrite ? { label: t('New page from a template'), onAdd: props.onGallery, touch } : undefined}>
          <Tree
            label={t('Templates')}
            nodes={templateNodes}
            expanded={[]}
            onExpandedChange={() => {}}
            current={current}
            touch={touch}
            onOpen={canWrite ? fromTemplate : onOpen}
            onAdd={canWrite ? fromTemplate : undefined}
            addLabel={(title) => t('New page from the template “{title}”', { title })}
            onMenu={canWrite ? (id, at) => setTemplateMenu({ id, title: templates.find((p) => p.id === id)?.title || t('Untitled'), at, open: true }) : undefined}
            menuLabel={rowTools.menuLabel}
          />
        </Section>
      )}

      <div className="mt-auto flex flex-col gap-50">
        <NavRow
          ref={trashRow}
          inTree
          icon={<TrashIcon />}
          label={t('Trash')}
          touch={touch}
          onClick={() => {
            setTrashUsed(true);
            setTrash(true);
          }}
        />
        <Person
          me={props.me}
          version={props.version}
          language={props.language}
          onLanguage={props.onLanguage}
          notesMode={props.notesMode}
          onNotesMode={props.onNotesMode}
          onSignOut={props.onSignOut}
          focus={props.focusPerson}
          onLoadFailed={() => props.onLoadFailed(menuFailed())}
          touch={touch}
        />
      </div>

      {menu && menuPage && (
        <OnDemand
          onFailed={() => {
            setMenu(null);
            props.onLoadFailed(menuFailed());
          }}
        >
          <PageMenu
            open={menu.open}
            sheet={touch}
            label={t('Page actions')}
            title={menuPage.title || t('Untitled')}
            sections={pageMenuSections({ place: 'sidebar', canWrite, topLevel: !menuPage.parentId, inDatabase: pages?.find((p) => p.id === menuPage.parentId)?.type === 'collection', collection: menuPage.type === 'collection', elsewhere: elsewhere.length > 0 })}
            is={{ favourite: favorites.includes(menu.id) }}
            elsewhere={elsewhere}
            onRun={(action, to) => {
              if (to) asking.current = { page: menuPage, to };
              else run(action as PageCommand, menu.id);
            }}
            anchor={() => (menu.at.isConnected ? menu.at.getBoundingClientRect() : null)}
            onClose={() => setMenu((m) => m && { ...m, open: false })}
            onClosed={() => {
              // Back to the row it was opened from, unless an action moved
              // focus on (Rename's field, a page made).
              const at = menu.at.closest('[role="treeitem"]') as HTMLElement | null;
              if (!document.activeElement || document.activeElement === document.body) at?.focus();
              setMenu(null);
              // Once the row has the focus: the question gives it back there.
              if (asking.current) setMoving({ ...asking.current, open: true });
              asking.current = null;
            }}
          />
        </OnDemand>
      )}
      {templateMenu && (
        <OnDemand
          onFailed={() => {
            setTemplateMenu(null);
            props.onLoadFailed(menuFailed());
          }}
        >
          <TemplateMenu
            open={templateMenu.open}
            sheet={touch}
            title={templateMenu.title}
            onRun={(action) => {
              const { id } = templateMenu;
              if (action === 'editTemplate') onOpen(id);
              else if (action === 'removeTemplateFlag') void commands.removeTemplateFlag(id);
              else void commands.trash(templates.find((p) => p.id === id) ?? { id });
            }}
            anchor={() => (templateMenu.at.isConnected ? templateMenu.at.getBoundingClientRect() : null)}
            onClose={() => setTemplateMenu((m) => m && { ...m, open: false })}
            onClosed={() => {
              if (!document.activeElement || document.activeElement === document.body) (templateMenu.at.closest('[role="treeitem"]') as HTMLElement | null)?.focus();
              setTemplateMenu(null);
            }}
          />
        </OnDemand>
      )}
      {moving && (
        <OnDemand
          onFailed={() => {
            setMoving(null);
            props.onLoadFailed(menuFailed());
          }}
        >
          <MoveQuestion
            {...moving}
            from={workspace?.name ?? ''}
            touch={touch}
            onCancel={() => setMoving({ ...moving, open: false })}
            onMove={() => {
              setMoving({ ...moving, open: false });
              commands.moveTo(moving.page.id, moving.to);
            }}
          />
        </OnDemand>
      )}
      {trashUsed && (
        <OnDemand
          onFailed={() => {
            setTrash(false);
            setTrashUsed(false);
            props.onLoadFailed(t('The trash could not be loaded. Reload the page and try again.'));
          }}
        >
          <Trash open={trash} onClose={() => setTrash(false)} pages={pages ?? []} workspace={wsId} canWrite={canWrite} touch={touch} onRestore={commands.restore} onDeleteForever={commands.deleteForever} />
        </OnDemand>
      )}
    </nav>
  );
}

/** A section's head, muted, its count beside it, over its tree. `add`: a + at
 *  its end. */
function Section({ title, count, add, children }: { title: string; count?: number; add?: { label: string; onAdd: (from: HTMLElement) => void; touch: boolean }; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-50">
      <div className="flex items-center justify-between">
        <h2 className="m-0 px-100 font-mono text-xs tracking-label text-text-muted uppercase">
          {title}
          {count !== undefined && <span> · {count}</span>}
        </h2>
        {add && <Button emphasis="low" size={add.touch ? 'finger' : 'xs'} icon={<Plus />} label={add.label} onClick={(e) => add.onAdd(e.currentTarget as HTMLElement)} />}
      </div>
      {children}
    </section>
  );
}

/** The person at the foot, and their menu. */
function Person({
  me,
  version,
  language,
  onLanguage,
  notesMode,
  onNotesMode,
  onSignOut,
  focus,
  onLoadFailed,
  touch,
}: {
  me: User;
  version: string;
  language: string;
  onLanguage: (language: string) => void;
  notesMode: boolean;
  onNotesMode: () => void;
  onSignOut: () => void;
  focus?: boolean;
  onLoadFailed: () => void;
  touch: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focus) button.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const name = me.name || me.email;
  return (
    <>
      <NavRow
        ref={button}
        menu
        expanded={open}
        touch={touch}
        icon={<Avatar name={name} picture={me.avatar} tone={toneFor(me.id)} />}
        label={name}
        onClick={() => {
          setUsed(true);
          setOpen(!open);
        }}
      />
      {used && (
        <OnDemand
          onFailed={() => {
            setOpen(false);
            setUsed(false);
            onLoadFailed();
          }}
        >
          <PersonMenu
            open={open}
            sheet={touch}
            name={name}
            version={version}
            language={language}
            onLanguage={onLanguage}
            notesMode={notesMode}
            onNotesMode={onNotesMode}
            onSignOut={onSignOut}
            anchor={() => button.current?.getBoundingClientRect() ?? null}
            onClose={() => setOpen(false)}
            onClosed={() => button.current?.focus()}
          />
        </OnDemand>
      )}
    </>
  );
}
