import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import type { Me, PageMeta, Workspace } from '../api';
import { t } from '../i18n';
import { settings } from '../settings';
import { Tree, type TreeNode } from '../ui/Tree';
import { NavRow } from '../ui/NavRow';
import { Button } from '../ui/Button';
import { Avatar, toneFor } from '../ui/Avatar';
import { SymbolGlyph } from '../ui/SymbolGlyph';
import { parseSymbol } from '../ui/symbol';
import { DatabaseIcon } from '../editor/icons';
import { ancestors, pageTree, type TreePage } from './pageTree';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';
import { CollapseIcon, NewPageIcon, PageIcon } from './icons';

const PersonMenu = lazy(() => import('./menus').then((m) => ({ default: m.PersonMenu })));

// The sidebar (spec 034, T010; mockup C1), the same on a desktop and inside
// the phone's drawer: the workspace switcher, New page, Favourites, the
// workspace's pages as Documents and Collections or as one tree (its
// treeMode, through pageTree.ts), and the person at the foot.
//
// Left out until their slice, rather than shown and dead: Search (slice 4),
// Trash (slice 5), the row's + and ⋯ and dragging (slice 3), the user menu's
// theme, language and Notes mode (slice 6). The foot keeps Sign out, which
// the page list it replaces had.

type User = NonNullable<Me['user']>;

export type SidebarProps = {
  pages: PageMeta[] | null;
  failed: boolean;
  favorites: string[];
  workspaces: Workspace[];
  workspace: Workspace | undefined;
  onWorkspace: (id: string) => void;
  /** The page on screen. */
  current?: string;
  onOpen: (id: string) => void;
  onNewPage: () => void;
  /** A desktop's «: folds the sidebar away. None in the drawer. */
  onCollapse?: () => void;
  /** The « button, for focus when the sidebar comes back. */
  collapseRef?: Ref<HTMLButtonElement>;
  me: User;
  /** The server's release, in the person's menu. */
  version: string;
  onSignOut: () => void;
  touch: boolean;
};

const glyph = (p: { icon: string; type: string }): ReactNode =>
  parseSymbol(p.icon).kind !== 'none' ? <SymbolGlyph value={p.icon} /> : p.type === 'collection' ? <DatabaseIcon /> : <PageIcon />;

const toNode = (p: TreePage): TreeNode => ({
  id: p.id,
  title: p.title || t('Untitled'),
  icon: glyph(p),
  mark: p.shared ? t('Shared') : undefined,
  children: p.children.map(toNode),
});

export function Sidebar(props: SidebarProps) {
  const { pages, failed, favorites, workspaces, workspace, current, onOpen, touch } = props;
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

  const mixed = mode === 'mixed';
  return (
    <nav aria-label={t('Sidebar')} className="flex min-h-full flex-col gap-300 p-150">
      {/* The workspace and its commands: one group, closer than the sections. */}
      <div className="flex flex-col gap-50">
        <div className="flex items-center gap-50">
          <div className="w-full min-w-0">
            <WorkspaceSwitcher workspaces={workspaces} current={workspace} onPick={props.onWorkspace} touch={touch} />
          </div>
          {props.onCollapse && <Button ref={props.collapseRef} emphasis="low" size="sm" icon={<CollapseIcon />} label={t('Hide sidebar')} onClick={props.onCollapse} />}
        </div>
        <NavRow inTree icon={<NewPageIcon />} label={t('New page')} touch={touch} onClick={props.onNewPage} />
      </div>

      {failed && pages === null && <p className="m-0 px-100 text-sm text-danger">{t('The pages could not be loaded. Try again.')}</p>}

      {favs.length > 0 && (
        <Section title={t('Favourites')}>
          <Tree label={t('Favourites')} nodes={favs} expanded={[]} onExpandedChange={() => {}} current={current} onOpen={onOpen} touch={touch} />
        </Section>
      )}
      {pages && (
        <Section title={mixed ? t('Pages') : t('Documents')} count={tree.docCount}>
          {docs.length ? (
            <Tree label={mixed ? t('Pages') : t('Documents')} nodes={docs} expanded={expanded} onExpandedChange={change} current={current} onOpen={onOpen} touch={touch} indentUpTo={touch ? 3 : undefined} />
          ) : (
            <p className="m-0 px-100 text-sm text-text-muted">{t('No pages yet.')}</p>
          )}
        </Section>
      )}
      {pages && !mixed && dbs.length > 0 && (
        <Section title={t('Collections')} count={tree.dbCount}>
          <Tree label={t('Collections')} nodes={dbs} expanded={expanded} onExpandedChange={change} current={current} onOpen={onOpen} touch={touch} />
        </Section>
      )}

      <div className="mt-auto">
        <Person me={props.me} version={props.version} onSignOut={props.onSignOut} touch={touch} />
      </div>
    </nav>
  );
}

/** A section's head, muted, its count beside it, over its tree. */
function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-50">
      <h2 className="m-0 px-100 font-mono text-xs tracking-label text-text-muted uppercase">
        {title}
        {count !== undefined && <span> · {count}</span>}
      </h2>
      {children}
    </section>
  );
}

/** The person at the foot, and their menu. */
function Person({ me, version, onSignOut, touch }: { me: User; version: string; onSignOut: () => void; touch: boolean }) {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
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
        <Suspense fallback={null}>
          <PersonMenu
            open={open}
            sheet={touch}
            name={name}
            version={version}
            onSignOut={onSignOut}
            anchor={() => button.current?.getBoundingClientRect() ?? null}
            onClose={() => setOpen(false)}
            onClosed={() => button.current?.focus()}
          />
        </Suspense>
      )}
    </>
  );
}
